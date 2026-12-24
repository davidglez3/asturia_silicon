//! Statements, words and expressions of the GNU syntax.

use silicon_core::cpu::rv32::{ABI_NAMES, Reg};

use super::{Assembler, Expression, SymbolRef};
use crate::cursor::Problem;

/// Parentheses inside others.
const MAX_DEPTH: u32 = 64;

/// Part of a line, without comments.
pub(super) struct Statement {
    /// Line, from 0.
    pub(super) line: usize,
    /// Where it starts within the line.
    pub(super) start: usize,
    text: String,
}

/// Splits the source at the ends of lines and at `;`.
pub(super) fn statements(lines: &[&str]) -> Vec<Statement> {
    let mut statements = Vec::new();
    let mut in_comment = false;
    for (line, text) in lines.iter().enumerate() {
        let mut current = String::new();
        let mut start = 0;
        let mut quote = None;
        let mut characters = text.char_indices().peekable();
        while let Some((at, character)) = characters.next() {
            let next = characters.peek().map(|(_, next)| *next);
            if in_comment {
                // Spaces keep the columns.
                current.extend(std::iter::repeat_n(' ', character.len_utf8()));
                if character == '*' && next == Some('/') {
                    characters.next();
                    current.push(' ');
                    in_comment = false;
                }
                continue;
            }
            match (quote, character) {
                (Some(_), '\\') => {
                    current.push(character);
                    if let Some((_, escaped)) = characters.next() {
                        current.push(escaped);
                    }
                    continue;
                }
                (Some(open), _) if open == character => quote = None,
                (None, '"' | '\'') => quote = Some(character),
                (None, '#') => break,
                (None, '/') if next == Some('/') => break,
                (None, '/') if next == Some('*') => {
                    characters.next();
                    current.push_str("  ");
                    in_comment = true;
                    continue;
                }
                (None, ';') => {
                    let text = std::mem::take(&mut current);
                    statements.push(Statement { line, start, text });
                    start = at + 1;
                    continue;
                }
                _ => {}
            }
            current.push(character);
        }
        if !current.trim().is_empty() {
            statements.push(Statement {
                line,
                start,
                text: current,
            });
        }
    }
    statements
}

/// Register with that name.
fn register(name: &str) -> Option<Reg> {
    if name == "fp" {
        return Reg::new(8);
    }
    if let Some(number) = ABI_NAMES.iter().position(|abi| *abi == name) {
        return Reg::new(number as u8);
    }
    let digits = name.strip_prefix('x')?;
    let number = digits.parse().ok().and_then(Reg::new)?;
    // Neither `x01` nor `x+1`.
    (number.index().to_string() == digits).then_some(number)
}

pub(super) struct Reader<'a> {
    text: &'a str,
    start: usize,
    at: usize,
    /// Open parentheses.
    depth: u32,
}

impl<'a> Reader<'a> {
    pub(super) fn new(statement: &'a Statement) -> Self {
        Self {
            text: &statement.text,
            start: statement.start,
            at: 0,
            depth: 0,
        }
    }

    fn rest(&mut self) -> &'a str {
        let rest = &self.text[self.at..];
        self.at += rest.len() - rest.trim_start().len();
        &self.text[self.at..]
    }

    /// Offset in the line of the next element.
    pub(super) fn position(&mut self) -> usize {
        self.rest();
        self.start + self.at
    }

    pub(super) fn at_end(&mut self) -> bool {
        self.rest().is_empty()
    }

    pub(super) fn finish(&mut self) -> Result<(), Problem> {
        let at = self.position();
        if self.at_end() {
            Ok(())
        } else {
            Err(Problem::new(at, "sobra texto al final de la instrucción"))
        }
    }

    pub(super) fn ignore_rest(&mut self) {
        self.at = self.text.len();
    }

    pub(super) fn peek(&mut self, symbol: char) -> bool {
        self.rest().starts_with(symbol)
    }

    pub(super) fn take(&mut self, symbol: char) -> bool {
        let found = self.peek(symbol);
        if found {
            self.at += symbol.len_utf8();
        }
        found
    }

    pub(super) fn expect(&mut self, symbol: char) -> Result<(), Problem> {
        let at = self.position();
        if self.take(symbol) {
            Ok(())
        } else if symbol == ',' {
            Err(Problem::new(at, "se esperaba una coma"))
        } else {
            Err(Problem::new(at, format!("se esperaba {symbol}")))
        }
    }

    fn peek_word(&mut self) -> Option<&'a str> {
        let rest = self.rest();
        let end = rest
            .find(|c: char| !c.is_ascii_alphanumeric() && !matches!(c, '_' | '.' | '$'))
            .unwrap_or(rest.len());
        (end > 0).then(|| &rest[..end])
    }

    /// A name, a number or a directive.
    pub(super) fn word(&mut self) -> Option<&'a str> {
        let word = self.peek_word()?;
        self.at += word.len();
        Some(word)
    }

    /// A name, possibly in quotes.
    pub(super) fn name(&mut self) -> Result<String, Problem> {
        let at = self.position();
        if self.peek('"') {
            let bytes = self.string()?;
            return String::from_utf8(bytes).map_err(|_| Problem::new(at, "nombre no válido"));
        }
        self.word()
            .map(str::to_owned)
            .ok_or_else(|| Problem::new(at, "se esperaba un nombre"))
    }

    pub(super) fn optional_register(&mut self) -> Option<Reg> {
        let reg = register(self.peek_word()?)?;
        self.word();
        Some(reg)
    }

    pub(super) fn register(&mut self) -> Result<Reg, Problem> {
        let at = self.position();
        self.optional_register()
            .ok_or_else(|| Problem::new(at, "se esperaba un registro, de x0 a x31 o por su nombre"))
    }

    /// Whether what follows is a register between parentheses.
    pub(super) fn base_follows(&mut self) -> bool {
        let before = self.at;
        let found = self.take('(') && self.optional_register().is_some() && self.take(')');
        self.at = before;
        found
    }

    /// `(reg)`.
    pub(super) fn base(&mut self) -> Result<Reg, Problem> {
        self.expect('(')?;
        let reg = self.register()?;
        self.expect(')')?;
        Ok(reg)
    }

    /// A character after `\`.
    fn escape(&mut self) -> Option<u8> {
        let rest = &self.text[self.at..];
        let digits = rest
            .bytes()
            .take(3)
            .take_while(|byte| (b'0'..=b'7').contains(byte))
            .count();
        if digits > 0 {
            self.at += digits;
            return Some(u32::from_str_radix(&rest[..digits], 8).ok()? as u8);
        }
        let character = rest.chars().next()?;
        self.at += character.len_utf8();
        Some(match character {
            'n' => b'\n',
            't' => b'\t',
            'r' => b'\r',
            'b' => 8,
            'f' => 12,
            '"' | '\'' | '\\' => character as u8,
            'x' => {
                let rest = &self.text[self.at..];
                let digits = rest.bytes().take_while(u8::is_ascii_hexdigit).count();
                let last = &rest[digits.saturating_sub(2)..digits];
                self.at += digits;
                u8::from_str_radix(last, 16).ok()?
            }
            _ => return None,
        })
    }

    /// Bytes between quotes.
    pub(super) fn string(&mut self) -> Result<Vec<u8>, Problem> {
        self.expect('"')?;
        let mut bytes = Vec::new();
        loop {
            let at = self.start + self.at;
            let Some(character) = self.text[self.at..].chars().next() else {
                return Err(Problem::new(at, "faltan las comillas de cierre"));
            };
            self.at += character.len_utf8();
            match character {
                '"' => return Ok(bytes),
                '\\' => bytes.push(
                    self.escape()
                        .ok_or_else(|| Problem::new(at, "secuencia de escape desconocida"))?,
                ),
                _ => bytes.extend(character.encode_utf8(&mut [0; 4]).as_bytes()),
            }
        }
    }

    /// A character between single quotes.
    fn character(&mut self) -> Result<i64, Problem> {
        let at = self.position();
        self.expect('\'')?;
        let character = self.text[self.at..].chars().next();
        self.at += character.map_or(0, char::len_utf8);
        let value = match character {
            Some('\\') => self.escape(),
            Some(character) if character.is_ascii() => Some(character as u8),
            _ => None,
        };
        match value {
            Some(value) if self.take('\'') => Ok(value.into()),
            _ => Err(Problem::new(at, "se esperaba un carácter entre comillas")),
        }
    }
}

/// Decimal, `0x`, `0b` or, with a leading zero, octal.
fn number(text: &str) -> Option<i64> {
    let lower = text.to_ascii_lowercase();
    let (digits, radix) = if let Some(digits) = lower.strip_prefix("0x") {
        (digits, 16)
    } else if let Some(digits) = lower.strip_prefix("0b") {
        (digits, 2)
    } else if lower.len() > 1 && lower.starts_with('0') {
        (&lower[1..], 8)
    } else {
        (lower.as_str(), 10)
    };
    let value = i64::from_str_radix(digits, radix).ok()?;
    (value <= u32::MAX.into()).then_some(value)
}

impl Assembler {
    /// Numbers and symbols joined by `+` and `-`.
    pub(super) fn expression(&self, reader: &mut Reader) -> Result<Expression, Problem> {
        let mut total = Expression::default();
        let mut sign = 1;
        loop {
            let at = reader.position();
            while reader.peek('-') || reader.peek('+') {
                if reader.take('-') {
                    sign = -sign;
                } else {
                    reader.take('+');
                }
            }
            let value = self.term(reader)?;
            total
                .add(sign, value)
                .ok_or_else(|| Problem::new(at, "la expresión es demasiado grande"))?;
            sign = 1;
            if !reader.peek('+') && !reader.peek('-') {
                return Ok(total);
            }
        }
    }

    fn term(&self, reader: &mut Reader) -> Result<Expression, Problem> {
        let at = reader.position();
        if reader.peek('\'') {
            return Ok(Expression::number(reader.character()?));
        }
        if reader.take('(') {
            reader.depth += 1;
            if reader.depth > MAX_DEPTH {
                return Err(Problem::new(at, "hay demasiados paréntesis"));
            }
            let value = self.expression(reader)?;
            reader.expect(')')?;
            reader.depth -= 1;
            return Ok(value);
        }
        let word = if reader.peek('"') {
            reader.name()?
        } else {
            let word = reader.word().map(str::to_owned);
            word.ok_or_else(|| Problem::new(at, "se esperaba un número o una etiqueta"))?
        };
        if let Some(value) = number(&word) {
            return Ok(Expression::number(value));
        }
        let name = match word.strip_suffix(['b', 'f']) {
            _ if !word.starts_with(|c: char| c.is_ascii_digit()) => word,
            // The last definition of a numeric label, or the next one.
            Some(digits) if digits.bytes().all(|byte| byte.is_ascii_digit()) => {
                let count = self.numeric.get(digits).copied().unwrap_or(0);
                format!("{digits}:{}", count + u32::from(word.ends_with('f')))
            }
            _ => {
                let message = format!("«{word}» no es un número válido de 32 bits");
                return Err(Problem::new(at, message));
            }
        };
        if let Some(super::Symbol::Value(value)) = self.symbols.get(&name) {
            // The value it has here: `.set` may change it later.
            let mut value = value.clone();
            // Any problem is reported here, not where it was defined.
            value
                .terms
                .iter_mut()
                .for_each(|(_, symbol)| symbol.at = at);
            return Ok(value);
        }
        Ok(Expression {
            constant: 0,
            terms: vec![(
                1,
                SymbolRef {
                    here: (name == ".").then(|| (self.section, self.sizes[self.section as usize])),
                    name,
                    at,
                },
            )],
        })
    }
}
