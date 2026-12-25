//! Set-associative cache with LRU replacement (`docs/architecture/HARDWARE.md`).

use super::Ram;

/// Sizes accepted, in bytes.
pub const SIZES: [u32; 7] = [16, 32, 64, 128, 256, 512, 1024];
/// Sizes of line accepted, in bytes.
pub const LINE_SIZES: [u32; 5] = [4, 8, 16, 32, 64];
/// Lines of a set accepted.
pub const WAYS: [u32; 4] = [1, 2, 4, 8];

/// Size and shape of a cache.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Geometry {
    /// Total size.
    pub bytes: u32,
    /// Size of each line.
    pub line_bytes: u32,
    /// Lines in which an address can be.
    pub ways: u32,
}

impl Default for Geometry {
    fn default() -> Self {
        Self {
            bytes: 128,
            line_bytes: 16,
            ways: 1,
        }
    }
}

impl Geometry {
    /// Whether the simulator can build it.
    pub fn is_valid(self) -> bool {
        SIZES.contains(&self.bytes)
            && LINE_SIZES.contains(&self.line_bytes)
            && WAYS.contains(&self.ways)
            && self.line_bytes * self.ways <= self.bytes
    }

    /// Groups of lines; each address belongs to one.
    pub fn sets(self) -> u32 {
        self.bytes / (self.line_bytes * self.ways)
    }
}

/// A copy of consecutive memory words.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Line<'a> {
    /// Address of the first word.
    pub address: u32,
    /// Contents.
    pub words: &'a [u32],
    /// Lines of its set used after it.
    pub age: u8,
}

/// Reads served since reset.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CacheStats {
    /// Without using the bus.
    pub hits: u64,
    /// After bringing a line from memory.
    pub misses: u64,
}

/// A line that has just been stored.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Filled {
    pub(crate) address: u32,
    pub(crate) set: u32,
    pub(crate) way: u32,
    /// Address of the line that was there.
    pub(crate) evicted: Option<u32>,
}

/// Words of the largest cache, which are also its lines when they are of one.
const MAX_WORDS: usize = 256;
const MAX_LINE_WORDS: usize = 16;

/// Not a multiple of a word, so no line has it.
const EMPTY: u32 = u32::MAX;

/// A cache. Lines are kept by sets, and inside each one by ways.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Cache {
    geometry: Geometry,
    line_shift: u32,
    /// Bits of an address inside a line.
    line_mask: u32,
    set_mask: u32,
    ways: usize,
    line_words: usize,
    /// Address of each line, or `EMPTY`. Only the first ones exist.
    addresses: [u32; MAX_WORDS],
    words: [u32; MAX_WORDS],
    /// In each set, 0 is the last used. They are always different.
    ages: [u8; MAX_WORDS],
    /// Words received of the line being brought.
    buffer: [u32; MAX_LINE_WORDS],
    received: usize,
    /// Address of that line, if there is any word.
    filling: u32,
    /// The read in progress was not in the cache.
    missed: bool,
    stats: CacheStats,
}

impl Cache {
    /// An empty cache. The geometry must be valid.
    pub(crate) fn new(geometry: Geometry) -> Self {
        debug_assert!(geometry.is_valid());
        let ways = geometry.ways as usize;
        Self {
            geometry,
            line_shift: geometry.line_bytes.trailing_zeros(),
            line_mask: geometry.line_bytes - 1,
            set_mask: geometry.sets() - 1,
            ways,
            line_words: (geometry.line_bytes / 4) as usize,
            addresses: [EMPTY; MAX_WORDS],
            words: [0; MAX_WORDS],
            ages: std::array::from_fn(|place| (place % ways) as u8),
            buffer: [0; MAX_LINE_WORDS],
            received: 0,
            filling: EMPTY,
            missed: false,
            stats: CacheStats::default(),
        }
    }

    /// Size and shape.
    pub fn geometry(&self) -> Geometry {
        self.geometry
    }

    /// Every place: by sets, and inside each one by ways.
    pub fn lines(&self) -> impl Iterator<Item = Option<Line<'_>>> {
        let count = (self.geometry.bytes / self.geometry.line_bytes) as usize;
        self.addresses[..count]
            .iter()
            .zip(self.words.chunks_exact(self.line_words))
            .zip(&self.ages)
            .map(|((address, words), age)| {
                (*address != EMPTY).then_some(Line {
                    address: *address,
                    words,
                    age: *age,
                })
            })
    }

    /// Reads served since reset.
    pub fn stats(&self) -> CacheStats {
        self.stats
    }

    #[inline]
    const fn base(&self, address: u32) -> u32 {
        address & !self.line_mask
    }

    /// Set of an address.
    #[inline]
    pub fn set(&self, address: u32) -> u32 {
        address >> self.line_shift & self.set_mask
    }

    /// Position of an address inside its line, in words.
    #[inline]
    const fn word(&self, address: u32) -> usize {
        ((address & self.line_mask) / 4) as usize
    }

    #[inline(always)]
    fn find(&self, address: u32) -> Option<usize> {
        let base = self.base(address);
        let set = self.set(address);
        if self.ways == 1 {
            let place = set as usize;
            return (self.addresses[place % MAX_WORDS] == base).then_some(place);
        }
        self.search(set, base)
    }

    /// Apart, to keep small the usual case.
    #[inline(never)]
    fn search(&self, set: u32, base: u32) -> Option<usize> {
        let first = set as usize * self.ways;
        (first..first + self.ways).find(|place| self.addresses[*place] == base)
    }

    /// Word at a valid address, if the cache has it.
    #[inline]
    pub fn get(&self, address: u32) -> Option<u32> {
        let place = self.find(address)?;
        Some(self.words[(place * self.line_words + self.word(address)) % MAX_WORDS])
    }

    /// Address of the next word needed to bring the line of `address`.
    pub(crate) fn missing(&self, address: u32) -> u32 {
        self.base(address) + 4 * self.received as u32
    }

    /// Returns whether the read in progress has just failed for the first time.
    pub(crate) fn miss(&mut self) -> bool {
        !std::mem::replace(&mut self.missed, true)
    }

    pub(crate) fn is_idle(&self) -> bool {
        !self.missed
    }

    /// The line becomes the last used of its set.
    #[inline]
    fn touch(&mut self, place: usize) {
        if self.ages[place % MAX_WORDS] != 0 {
            self.renew(place);
        }
    }

    #[inline(never)]
    fn renew(&mut self, place: usize) {
        let age = self.ages[place];
        let first = place / self.ways * self.ways;
        for other in &mut self.ages[first..first + self.ways] {
            *other += u8::from(*other < age);
        }
        self.ages[place] = 0;
    }

    /// Where a new line goes, in the set that starts at `first`: in the first
    /// empty place or, without any, in the one unused for longest.
    fn victim(&self, first: usize) -> usize {
        if self.ways == 1 {
            return first;
        }
        let mut places = first..first + self.ways;
        places
            .clone()
            .find(|place| self.addresses[*place] == EMPTY)
            .or_else(|| places.find(|place| usize::from(self.ages[*place]) == self.ways - 1))
            .expect("one of them is the oldest")
    }

    /// Receives a word; returns the line when it is complete, which counts as
    /// a use of it.
    pub(crate) fn receive(&mut self, address: u32, word: u32) -> Option<Filled> {
        self.filling = self.base(address);
        self.buffer[self.received] = word;
        self.received += 1;
        if self.received < self.line_words {
            return None;
        }
        self.received = 0;
        let set = self.set(address);
        let first = set as usize * self.ways;
        let place = self.victim(first);
        let old = std::mem::replace(&mut self.addresses[place], self.filling);
        let start = place * self.line_words;
        self.words[start..start + self.line_words].copy_from_slice(&self.buffer[..self.line_words]);
        self.touch(place);
        Some(Filled {
            address: self.filling,
            set,
            way: (place - first) as u32,
            evicted: (old != EMPTY).then_some(old),
        })
    }

    /// Finishes a read if the line is here, and counts it. Returns the word
    /// and, if it was a hit, its set and way.
    #[inline]
    pub(crate) fn serve(&mut self, address: u32) -> Option<(u32, Option<(u32, u32)>)> {
        let place = self.find(address)?;
        let word = self.words[(place * self.line_words + self.word(address)) % MAX_WORDS];
        self.touch(place);
        if std::mem::replace(&mut self.missed, false) {
            self.stats.misses += 1;
            return Some((word, None));
        }
        self.stats.hits += 1;
        let set = self.set(address);
        Some((word, Some((set, place as u32 - set * self.geometry.ways))))
    }

    /// Forgets the read in progress, but not the lines.
    pub(crate) fn abandon(&mut self) {
        self.received = 0;
        self.missed = false;
    }

    /// The memory changed: keeps the copies equal, also the one being brought.
    /// It does not count as a use.
    pub(crate) fn update(&mut self, address: u32, value: u32) {
        let word = self.word(address);
        if let Some(place) = self.find(address) {
            self.words[place * self.line_words + word] = value;
        }
        if word < self.received && self.filling == self.base(address) {
            self.buffer[word] = value;
        }
    }

    pub(crate) fn hash(&self, mut word: impl FnMut(u32)) {
        for line in self.lines() {
            word(line.map_or(EMPTY, |line| line.address));
            let words = line.map_or(&[0; MAX_LINE_WORDS][..self.line_words], |line| line.words);
            words.iter().copied().for_each(&mut word);
        }
        let count = (self.geometry.bytes / self.geometry.line_bytes) as usize;
        self.ages[..count]
            .iter()
            .for_each(|age| word((*age).into()));
        let received = self.buffer.iter().take(self.received);
        received.copied().for_each(&mut word);
        word(self.received as u32);
        word(self.missed.into());
    }

    /// Whether every copy equals the memory, which must always hold.
    pub fn is_coherent(&self, ram: &Ram) -> bool {
        let partial = &self.buffer[..self.received];
        let filling = (self.received > 0).then_some((self.filling, partial));
        self.lines()
            .flatten()
            .map(|line| (line.address, line.words))
            .chain(filling)
            .all(|(first, words)| {
                (first..)
                    .step_by(4)
                    .zip(words)
                    .all(|(address, word)| ram.read(address) == Ok(*word))
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// One set of two lines of two words.
    fn cache() -> Cache {
        Cache::new(Geometry {
            bytes: 16,
            line_bytes: 8,
            ways: 2,
        })
    }

    fn fill(cache: &mut Cache, address: u32) -> Filled {
        cache.miss();
        assert_eq!(cache.receive(address, address), None);
        cache.receive(address, address).unwrap()
    }

    #[test]
    fn a_line_that_was_brought_counts_as_used_even_if_nobody_reads_it() {
        let mut cache = cache();
        fill(&mut cache, 0);
        fill(&mut cache, 8);
        cache.abandon();
        assert_eq!(cache.stats(), CacheStats::default());
        assert_eq!(fill(&mut cache, 16).evicted, Some(0));
    }

    #[test]
    fn the_hash_includes_the_order_of_use() {
        let hash = |last: u32| {
            let mut cache = cache();
            fill(&mut cache, 0);
            fill(&mut cache, 8);
            for address in [8 - last, last] {
                assert!(cache.serve(address).is_some());
            }
            let mut words = Vec::new();
            cache.hash(|word| words.push(word));
            words
        };
        assert_ne!(hash(0), hash(8));
    }

    #[test]
    fn a_store_updates_the_copy_but_is_not_a_use() {
        let mut cache = cache();
        fill(&mut cache, 0);
        fill(&mut cache, 8);
        cache.update(4, 77);
        assert_eq!(cache.get(4), Some(77));
        assert_eq!(fill(&mut cache, 16).evicted, Some(0));
    }

    #[test]
    fn a_line_left_halfway_changes_nothing() {
        let mut cache = cache();
        fill(&mut cache, 0);
        let before: Vec<_> = cache.lines().map(|line| line.map(|l| l.address)).collect();
        cache.receive(8, 1);
        cache.abandon();
        let after: Vec<_> = cache.lines().map(|line| line.map(|l| l.address)).collect();
        assert_eq!(before, after);
        assert_eq!(cache.missing(12), 8);
    }

    #[test]
    fn a_read_left_halfway_does_not_spoil_the_next_one() {
        let mut cache = cache();
        fill(&mut cache, 0);
        assert!(cache.serve(0).is_some());
        cache.miss();
        cache.receive(8, 1);
        cache.abandon();
        assert!(cache.serve(0).is_some());
        assert_eq!((cache.stats().hits, cache.stats().misses), (1, 1));
    }

    #[test]
    fn the_hash_includes_the_line_on_its_way() {
        let hash = |cache: &Cache| {
            let mut words = Vec::new();
            cache.hash(|word| words.push(word));
            words
        };
        let mut cache = cache();
        let mut seen = vec![hash(&cache)];
        cache.miss();
        seen.push(hash(&cache));
        cache.receive(0, 7);
        seen.push(hash(&cache));
        cache.update(0, 8);
        seen.push(hash(&cache));
        for (index, one) in seen.iter().enumerate() {
            assert!(!seen[..index].contains(one), "{index}");
        }
    }

    #[test]
    fn a_store_reaches_the_words_already_received() {
        let mut cache = cache();
        cache.receive(0, 1);
        cache.update(0, 50);
        // Not received yet: the memory will give the new value.
        cache.update(4, 60);
        cache.update(16, 70);
        cache.receive(0, 61);
        assert_eq!((cache.get(0), cache.get(4)), (Some(50), Some(61)));
    }
}
