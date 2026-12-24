//! Direct-mapped cache (`docs/architecture/HARDWARE.md`).

use super::Ram;

/// Lines of each cache.
pub const LINES: usize = 8;
/// Words of each line.
pub const LINE_WORDS: usize = 4;
/// Bytes of each line.
pub const LINE_BYTES: u32 = 4 * LINE_WORDS as u32;

/// A copy of consecutive memory words.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Line {
    /// Address of the first word.
    pub address: u32,
    /// Contents.
    pub words: [u32; LINE_WORDS],
}

/// Reads served since reset.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CacheStats {
    /// Without using the bus.
    pub hits: u64,
    /// After bringing a line from memory.
    pub misses: u64,
}

/// A cache. Every address can only be in one line, given by its bits 4 to 6.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Cache {
    lines: [Option<Line>; LINES],
    /// Words received of the line being brought.
    buffer: [u32; LINE_WORDS],
    received: usize,
    /// The read in progress was not in the cache.
    missed: bool,
    stats: CacheStats,
}

const fn base(address: u32) -> u32 {
    address & !(LINE_BYTES - 1)
}

const fn position(address: u32) -> (usize, usize) {
    (
        (address / LINE_BYTES) as usize % LINES,
        (address / 4) as usize % LINE_WORDS,
    )
}

impl Cache {
    /// Lines, by position.
    pub fn lines(&self) -> &[Option<Line>; LINES] {
        &self.lines
    }

    /// Reads served since reset.
    pub fn stats(&self) -> CacheStats {
        self.stats
    }

    /// Word at a valid address, if the cache has it.
    pub fn get(&self, address: u32) -> Option<u32> {
        let (index, word) = position(address);
        self.lines[index]
            .filter(|line| line.address == base(address))
            .map(|line| line.words[word])
    }

    /// Address of the next word needed to bring the line of `address`.
    pub(crate) fn missing(&self, address: u32) -> u32 {
        base(address) + 4 * self.received as u32
    }

    /// Returns whether the read in progress has just failed for the first time.
    pub(crate) fn miss(&mut self) -> bool {
        !std::mem::replace(&mut self.missed, true)
    }

    pub(crate) fn is_idle(&self) -> bool {
        !self.missed
    }

    /// Receives a word; returns the address of the line when it is complete.
    pub(crate) fn receive(&mut self, address: u32, word: u32) -> Option<u32> {
        self.buffer[self.received] = word;
        self.received += 1;
        if self.received < LINE_WORDS {
            return None;
        }
        self.received = 0;
        let address = base(address);
        self.lines[position(address).0] = Some(Line {
            address,
            words: self.buffer,
        });
        Some(address)
    }

    /// Counts a finished read; returns whether it was a hit.
    pub(crate) fn finish(&mut self) -> bool {
        let hit = !std::mem::replace(&mut self.missed, false);
        if hit {
            self.stats.hits += 1;
        } else {
            self.stats.misses += 1;
        }
        hit
    }

    /// Forgets the read in progress, but not the lines.
    pub(crate) fn abandon(&mut self) {
        self.received = 0;
        self.missed = false;
    }

    /// The memory changed: keeps the copy equal, if there is one.
    pub(crate) fn update(&mut self, address: u32, value: u32) {
        let (index, word) = position(address);
        if let Some(line) = &mut self.lines[index]
            && line.address == base(address)
        {
            line.words[word] = value;
        }
        // The words already received might be of this line and out of date.
        self.received = 0;
    }

    pub(crate) fn hash(&self, mut word: impl FnMut(u32)) {
        for line in &self.lines {
            word(line.map_or(u32::MAX, |line| line.address));
            let words = line.map_or([0; LINE_WORDS], |line| line.words);
            words.into_iter().for_each(&mut word);
        }
        let received = self.buffer.iter().take(self.received);
        received.copied().for_each(&mut word);
        word(self.received as u32);
        word(self.missed.into());
    }

    /// Whether every copy equals the memory, which must always hold.
    pub fn is_coherent(&self, ram: &Ram) -> bool {
        self.lines.iter().flatten().all(|line| {
            (line.address..)
                .step_by(4)
                .zip(line.words)
                .all(|(address, word)| ram.read(address) == Ok(word))
        })
    }
}
