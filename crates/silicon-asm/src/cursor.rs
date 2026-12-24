//! Reading of the elements of one line.

use silicon_core::cpu::isa::{Reg, Src};

use crate::{Diagnostic, LabelRef, Target};

/// An error at a byte offset of the current line.
pub(crate) struct Problem {
    at: usize,
    message: String,
}

impl Problem {
    pub(crate) fn new(at: usize, message: impl Into<String>) -> Self {
        Self {
            at,
            message: message.into(),
        }
    }

    /// The same problem, somewhere else.
    pub(crate) fn moved(self, at: usize) -> Self {
        Self { at, ..self }
    }

    pub(crate) fn locate(self, line: u32, text: &str) -> Diagnostic {
        let column = text[..self.at].encode_utf16().count() as u32 + 1;
        Diagnostic {
            line,
            column,
            message: self.message,
        }
    }
}

/// Register with that name, ignoring case.
pub(crate) fn register(name: &str) -> Option<Reg> {
    match name.as_bytes() {
        [b'r' | b'R', digit @ b'0'..=b'7'] => Reg::new(digit - b'0'),
        _ => None,
    }
}

/// Position within the code of a line; the comment is excluded.
pub(crate) struct Cursor<'a> {
    code: &'a str,
    at: usize,
}

impl<'a> Cursor<'a> {
    pub(crate) fn new(line: &'a str) -> Self {
        let code = line.split(';').next().unwrap_or_default();
        Self { code, at: 0 }
    }

    /// Offset of the next element, after skipping spaces.
    pub(crate) fn position(&mut self) -> usize {
        let rest = &self.code[self.at..];
        self.at += rest.len() - rest.trim_start().len();
        self.at
    }

    fn rest(&mut self) -> &'a str {
        let at = self.position();
        &self.code[at..]
    }

    pub(crate) fn at_end(&mut self) -> bool {
        self.rest().is_empty()
    }

    pub(crate) fn finish(&mut self) -> Result<(), Problem> {
        if self.at_end() {
            Ok(())
        } else {
            Err(Problem::new(self.at, "sobra texto al final de la línea"))
        }
    }

    pub(crate) fn take(&mut self, symbol: char) -> bool {
        let found = self.rest().starts_with(symbol);
        if found {
            self.at += symbol.len_utf8();
        }
        found
    }

    pub(crate) fn expect(&mut self, symbol: char, message: &str) -> Result<(), Problem> {
        if self.take(symbol) {
            Ok(())
        } else {
            Err(Problem::new(self.at, message))
        }
    }

    pub(crate) fn comma(&mut self) -> Result<(), Problem> {
        self.expect(',', "se esperaba una coma")
    }

    fn peek_word(&mut self) -> Option<&'a str> {
        let rest = self.rest();
        let end = rest
            .find(|c: char| !c.is_ascii_alphanumeric() && c != '_')
            .unwrap_or(rest.len());
        (end > 0).then(|| &rest[..end])
    }

    /// Letters, digits and underscores.
    pub(crate) fn word(&mut self) -> Option<&'a str> {
        let word = self.peek_word()?;
        self.at += word.len();
        Some(word)
    }

    pub(crate) fn optional_register(&mut self) -> Option<Reg> {
        let reg = register(self.peek_word()?)?;
        self.word();
        Some(reg)
    }

    pub(crate) fn register(&mut self) -> Result<Reg, Problem> {
        let at = self.position();
        self.optional_register()
            .ok_or_else(|| Problem::new(at, "se esperaba un registro de R0 a R7"))
    }

    pub(crate) fn label_ref(&mut self) -> Result<Option<LabelRef>, Problem> {
        let at = self.position();
        match self.peek_word() {
            Some(name) if !name.starts_with(|c: char| c.is_ascii_digit()) => {
                crate::check_label(name, at)?;
                self.word();
                Ok(Some(LabelRef {
                    name: name.to_owned(),
                    at,
                }))
            }
            _ => Ok(None),
        }
    }

    /// A number with optional sign, in decimal, `0x` or `0b`.
    pub(crate) fn number(&mut self) -> Result<i64, Problem> {
        let at = self.position();
        let negative = self.take('-');
        if !negative {
            self.take('+');
        }
        let magnitude = self.magnitude(at)?;
        Ok(if negative { -magnitude } else { magnitude })
    }

    fn magnitude(&mut self, at: usize) -> Result<i64, Problem> {
        // The digits must follow the sign directly.
        let adjacent = !self.code[self.at..].starts_with(char::is_whitespace);
        let text = self.peek_word().filter(|_| adjacent);
        let text = text.ok_or_else(|| Problem::new(at, "se esperaba un número"))?;
        self.word();
        let lower = text.to_ascii_lowercase();
        let (digits, radix) = if let Some(digits) = lower.strip_prefix("0x") {
            (digits, 16)
        } else if let Some(digits) = lower.strip_prefix("0b") {
            (digits, 2)
        } else {
            (lower.as_str(), 10)
        };
        if digits.is_empty() || !digits.chars().all(|c| c.is_digit(radix)) {
            return Err(Problem::new(at, format!("«{text}» no es un número válido")));
        }
        i64::from_str_radix(digits, radix)
            .map_err(|_| Problem::new(at, "el número es demasiado grande"))
    }

    fn in_range(at: usize, value: i64, min: i64, max: i64) -> Result<i64, Problem> {
        if (min..=max).contains(&value) {
            Ok(value)
        } else {
            Err(Problem::new(
                at,
                format!("el valor debe estar entre {min} y {max}"),
            ))
        }
    }

    pub(crate) fn immediate(&mut self, min: i64, max: i64) -> Result<i64, Problem> {
        let at = self.position();
        self.expect('#', "se esperaba # y un número")?;
        Self::in_range(at, self.number()?, min, max)
    }

    /// Register or immediate in the given range.
    pub(crate) fn source(&mut self, min: i64, max: i64) -> Result<Src, Problem> {
        if let Some(reg) = self.optional_register() {
            return Ok(Src::Reg(reg));
        }
        let at = self.position();
        if !self.rest().starts_with('#') {
            return Err(Problem::new(at, "se esperaba un registro o # y un número"));
        }
        Ok(Src::Imm(self.immediate(min, max)? as u16))
    }

    pub(crate) fn signed_source(&mut self) -> Result<Src, Problem> {
        self.source(i16::MIN.into(), i16::MAX.into())
    }

    /// `[ra]`, `[ra + #n]` or `[ra - #n]`.
    pub(crate) fn address(&mut self) -> Result<(Reg, i16), Problem> {
        self.expect('[', "se esperaba una dirección como [R1 + #4]")?;
        let base = self.register()?;
        let at = self.position();
        let negative = self.take('-');
        let mut offset = 0;
        if negative || self.take('+') {
            self.expect('#', "se esperaba # y un número")?;
            let value = if negative {
                let digits = self.position();
                -self.magnitude(digits)?
            } else {
                self.number()?
            };
            offset = Self::in_range(at, value, i16::MIN.into(), i16::MAX.into())? as i16;
        }
        self.expect(']', "se esperaba ]")?;
        Ok((base, offset))
    }

    pub(crate) fn target(&mut self) -> Result<Target, Problem> {
        if let Some(label) = self.label_ref()? {
            return Ok(Target::Label(label));
        }
        let at = self.position();
        if !self.rest().starts_with('#') {
            return Err(Problem::new(at, "se esperaba una etiqueta o # y un número"));
        }
        let offset = self.immediate(i16::MIN.into(), i16::MAX.into())?;
        Ok(Target::Offset(offset as i16))
    }
}
