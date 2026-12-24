//! Four-valued signals and the system bus.

/// Logic level of one line.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Level {
    /// Driven low.
    Zero,
    /// Driven high.
    One,
    /// Not driven.
    Z,
    /// Contention or unknown.
    X,
}

/// Up to 32 lines. Each line records whether something pulls it low and
/// whether something pulls it high: neither is `Z`, both is `X`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Lines {
    low: u32,
    high: u32,
}

impl Lines {
    /// No line driven.
    pub const FLOATING: Self = Self { low: 0, high: 0 };

    /// Drives the `width` lowest lines (at most 32) with `value`.
    pub const fn driven(value: u32, width: u32) -> Self {
        let mask = if width >= 32 {
            u32::MAX
        } else {
            (1 << width) - 1
        };
        Self::driven_on(value, mask)
    }

    /// Drives with `value` only the lines of a mask.
    pub const fn driven_on(value: u32, mask: u32) -> Self {
        Self {
            low: !value & mask,
            high: value & mask,
        }
    }

    /// A single line at the given level.
    pub const fn single(level: Level) -> Self {
        match level {
            Level::Zero => Self { low: 1, high: 0 },
            Level::One => Self { low: 0, high: 1 },
            Level::Z => Self::FLOATING,
            Level::X => Self { low: 1, high: 1 },
        }
    }

    /// Resolves two drivers connected to the same lines.
    pub const fn resolve(self, other: Self) -> Self {
        Self {
            low: self.low | other.low,
            high: self.high | other.high,
        }
    }

    /// Level of one line; lines above 31 are never driven.
    pub const fn level(self, line: u32) -> Level {
        if line > 31 {
            return Level::Z;
        }
        match (self.low >> line & 1, self.high >> line & 1) {
            (0, 0) => Level::Z,
            (1, 0) => Level::Zero,
            (0, _) => Level::One,
            _ => Level::X,
        }
    }

    /// Mask of the lines in contention.
    pub const fn contention(self) -> u32 {
        self.low & self.high
    }

    /// Numeric value, only if all 32 lines are `0` or `1`.
    pub const fn value(self) -> Option<u32> {
        if self.low ^ self.high == u32::MAX {
            Some(self.high)
        } else {
            None
        }
    }

    /// Raw `(low, high)` masks, for compact transport.
    pub const fn masks(self) -> (u32, u32) {
        (self.low, self.high)
    }
}

/// Component able to drive the bus.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Driver {
    /// The processor, only master in v1.
    Cpu,
    /// The memory.
    Ram,
    /// A memory-mapped device.
    Device,
}

/// Control line numbers.
pub mod control {
    /// Read request.
    pub const READ: u32 = 0;
    /// Write request.
    pub const WRITE: u32 = 1;
}

/// System bus: address and control, driven by the CPU, and shared data.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Bus {
    address: Lines,
    control: Lines,
    byte_enables: Lines,
    cpu_data: Lines,
    ram_data: Lines,
    device_data: Lines,
}

impl Bus {
    /// Releases every driver.
    pub fn release(&mut self) {
        *self = Self::default();
    }

    /// The CPU requests a read.
    pub fn request_read(&mut self, address: u32) {
        self.address = Lines::driven(address, 32);
        self.control = Lines::driven(1 << control::READ, 2);
    }

    /// The CPU requests a write. The data are driven separately.
    pub fn request_write(&mut self, address: u32) {
        self.address = Lines::driven(address, 32);
        self.control = Lines::driven(1 << control::WRITE, 2);
    }

    /// The CPU says which of the 4 bytes of the word take part. Only the
    /// processors able to access single bytes have these lines.
    pub fn select_bytes(&mut self, mask: u32) {
        self.byte_enables = Lines::driven(mask, 4);
    }

    /// Sets what one component drives on the data lines.
    pub fn drive_data(&mut self, driver: Driver, lines: Lines) {
        match driver {
            Driver::Cpu => self.cpu_data = lines,
            Driver::Ram => self.ram_data = lines,
            Driver::Device => self.device_data = lines,
        }
    }

    /// Resolved data lines.
    pub fn data(&self) -> Lines {
        self.cpu_data
            .resolve(self.ram_data)
            .resolve(self.device_data)
    }

    /// What one component is driving on the data lines.
    pub fn data_from(&self, driver: Driver) -> Lines {
        match driver {
            Driver::Cpu => self.cpu_data,
            Driver::Ram => self.ram_data,
            Driver::Device => self.device_data,
        }
    }

    /// Address lines.
    pub fn address(&self) -> Lines {
        self.address
    }

    /// Byte enable lines; the lowest one is that of bits 0 to 7.
    pub fn byte_enables(&self) -> Lines {
        self.byte_enables
    }

    /// Control lines; see [`control`].
    pub fn control(&self) -> Lines {
        self.control
    }
}
