// Small procedural score and effects. All audio starts from a user gesture.
export class AudioBus {
  private ctx?: AudioContext
  private master?: GainNode
  private drone?: OscillatorNode
  private engine?: GainNode
  private beat = 0
  private next = 0
  private last = 0
  private score = new Audio('/fall.mp3')
  // Prime media playback inside the launch gesture on mobile browsers.
  prepareOpening() {
    this.score.muted = true
    void this.score
      .play()
      .then(() => {
        if (this.score.muted) this.score.pause()
      })
      .catch(() => {})
  }
  syncOpening(time: number, paused: boolean) {
    if (paused) {
      this.stopOpening()
      return
    }
    if (this.score.muted || Math.abs(this.score.currentTime - time) > 1) this.score.currentTime = time
    this.score.muted = false
    if (this.score.paused && !this.score.ended) void this.score.play().catch(() => {})
  }
  stopOpening() {
    this.score.pause()
  }
  unlock() {
    if (!window.AudioContext) return
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext())
      this.master = c.createGain()
      this.master.connect(c.destination)
      this.engine = c.createGain()
      this.engine.gain.value = 0
      this.engine.connect(this.master)
      this.drone = c.createOscillator()
      this.drone.type = 'triangle'
      this.drone.connect(this.engine)
      this.drone.start()
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }
  volume(v: number) {
    this.score.volume = v
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05)
  }
  private tone(freq: number, to: number, len: number, amp: number, type: OscillatorType = 'sine', delay = 0) {
    const c = this.ctx
    if (!c || !this.master) return
    const time = c.currentTime + delay
    const o = c.createOscillator(),
      g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, time)
    o.frequency.exponentialRampToValueAtTime(to, time + len)
    g.gain.setValueAtTime(0.0001, time)
    g.gain.exponentialRampToValueAtTime(amp, time + 0.013)
    g.gain.exponentialRampToValueAtTime(0.0001, time + len)
    o.connect(g)
    g.connect(this.master)
    o.start(time)
    o.stop(time + len)
  }
  effect(name: string, loud = false) {
    if (name === 'radio' || name === 'transmission') {
      this.tone(875, 875, 0.087, 0.09)
      this.tone(1100, 1100, 0.15, 0.08, 'sine', 0.11)
      const c = this.ctx
      if (c && this.master) {
        const buff = c.createBuffer(1, c.sampleRate * 0.36, c.sampleRate),
          data = buff.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() - 0.5) * 0.19 * (1 - i / data.length)
        const source = c.createBufferSource(),
          band = c.createBiquadFilter()
        band.type = 'bandpass'
        band.frequency.value = 1750
        source.buffer = buff
        source.connect(band)
        band.connect(this.master)
        source.start()
      }
      if (name === 'transmission') {
        this.tone(71, 69, 10, 0.46, 'triangle')
        this.tone(144, 135, 9, 0.14, 'sine', 0.5)
        this.tone(456, 460, 5, 0.16, 'sine', 4.9)
        this.tone(46, 22, 5, 0.61, 'triangle', 5)
      }
    }
    if (name === 'jump') {
      this.tone(42, 320, 3.6, 0.53, 'triangle')
      this.tone(73, 790, 3.4, 0.28, 'sine')
      this.tone(152, 23, 2.3, 0.95, 'triangle', 2.75)
      this.tone(1200, 90, 1.5, 0.13, 'triangle', 2.85)
    }
    if (name === 'shaadi') {
      for (const [i, hz] of [523, 659, 784, 1047, 988, 784, 1047].entries()) {
        this.tone(hz, hz * 1.015, i === 6 ? 0.7 : 0.2, 0.16, 'triangle', i * 0.115)
        if (!(i % 2)) this.tone(174, 63, 0.19, 0.25, 'sine', i * 0.115)
      }
    }
    if (name === 'oops') {
      for (const [i, hz] of [392, 330, 277, 220].entries())
        this.tone(hz, hz * 0.84, 0.45, 0.19, 'triangle', i * 0.22)
    }
    if (name === 'click') this.tone(610, 960, 0.13, 0.088)
    if (name === 'alert' || name === 'breach') {
      this.tone(560, 440, 0.37, 0.17)
      this.tone(560, 680, 0.4, 0.15, 'sine', 0.22)
    }
    if (name === 'burst') {
      this.tone(128, 24, 1.85, 0.77, 'triangle')
      const c = this.ctx
      if (!c || !this.master) return
      const buff = c.createBuffer(1, c.sampleRate * 1.4, c.sampleRate),
        samples = buff.getChannelData(0)
      for (let i = 0; i < samples.length; i++)
        samples[i] = (Math.random() - 0.5) * Math.exp((-7 * i) / samples.length)
      const source = c.createBufferSource(),
        filter = c.createBiquadFilter()
      filter.frequency.value = 830
      filter.frequency.exponentialRampToValueAtTime(63, c.currentTime + 1.2)
      source.buffer = buff
      source.connect(filter)
      filter.connect(this.master)
      source.start()
    }
    if (name === 'missile') this.tone(830, 46, 0.72, 0.15, 'triangle')
    if (name === 'plasma' && this.ctx && (loud || this.ctx.currentTime - this.last > 0.13)) {
      this.last = this.ctx.currentTime
      this.tone(970, 83, 0.18, loud ? 0.165 : 0.055, 'triangle')
    }
    if (name === 'impact' && loud) this.tone(122, 42, 0.3, 0.22, 'triangle')
  }
  update(active: boolean, combat: boolean, speed: number) {
    const c = this.ctx
    if (!c || !this.engine || !this.drone) return
    this.engine.gain.setTargetAtTime(active ? 0.06 + speed * 0.00068 : 0, c.currentTime, 0.16)
    this.drone.frequency.setTargetAtTime(45 + speed * 0.72, c.currentTime, 0.1)
    if (!active || c.currentTime < this.next) return
    const i = this.beat++,
      root = [55, 41.2, 49, 36.7][Math.floor(i / 16) % 4]
    this.next = c.currentTime + (combat ? 0.225 : 0.34)
    if (i % 4 === 0) {
      this.tone(root, root, 2.4, 0.19, 'triangle')
      this.tone(115, 29, 0.53, 0.27)
    }
    if (i % 8 === 0) this.tone(root * 3, root * 3.01, 3.8, 0.093)
    const note = root * [2, 3, 4, 6, 3, 4, 2, 4.5][i % 8]
    this.tone(note, note, 0.65, combat ? 0.078 : 0.053, 'sine')
  }
}
