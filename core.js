(function () {
  class MatchGame {
    constructor(options = {}) {
      this.random = options.random || Math.random;
      this.roundSeconds = options.roundSeconds || 45;
      this.reviveSeconds = options.reviveSeconds || 15;
      this.state = 'ready';
      this.board = [];
      this.slots = [];
      this.score = 0;
      this.remaining = this.roundSeconds;
      this.combo = 0;
      this.elapsed = 0;
      this.lastMatchAt = -Infinity;
      this.revived = false;
      this.cleared = 0;
      this.bossPhase = null;
    }

    start() {
      const groups = Array.from({ length: 11 }, (_, type) => type);
      const extras = groups.slice();
      while (groups.length < 14) {
        groups.push(extras.splice(Math.floor(this.random() * extras.length), 1)[0]);
      }
      const tiles = Array.from({ length: groups.length * 3 }, (_, id) => ({
        id, type: groups[Math.floor(id / 3)]
      }));
      for (let i = tiles.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
      }
      this.board = tiles.map((tile, position) => ({ ...tile, position }));
      this.slots = [];
      this.score = 0;
      this.combo = 0;
      this.elapsed = 0;
      this.remaining = this.roundSeconds;
      this.lastMatchAt = -Infinity;
      this.revived = false;
      this.cleared = 0;
      this.state = 'playing';
      this.bossAt = 8 + Math.floor(this.random() * 18);
      this.bossPhase = null;
      this.bossTime = 0;
    }

    pick(id) {
      if (this.state !== 'playing' || this.bossPhase) return null;
      const tile = this.board.find(item => item && item.id === id);
      if (!tile) return null;
      this.board[tile.position] = null;
      const lastSame = this.slots.reduce(
        (last, item, i) => item.type === tile.type ? i : last, -1
      );
      this.slots.splice(lastSame < 0 ? this.slots.length : lastSame + 1, 0, tile);
      const matching = this.slots.filter(item => item.type === tile.type);
      let points = 0;
      if (matching.length === 3) {
        this.slots = this.slots.filter(item => item.type !== tile.type);
        this.combo = this.elapsed - this.lastMatchAt <= 2.4 ? this.combo + 1 : 1;
        this.lastMatchAt = this.elapsed;
        points = 100 + Math.min(this.combo - 1, 9) * 25;
        this.score += points;
        this.cleared += 3;
      }
      if (this.board.every(item => !item) && this.slots.length === 0) {
        this.state = 'won';
        this.score += Math.ceil(this.remaining) * 10;
      } else if (this.slots.length >= 7) {
        this.state = this.revived ? 'lost' : 'full';
      }
      return { tile, matched: matching.length === 3, points, combo: this.combo };
    }

    pretendWork() {
      if (this.bossPhase !== 'alert') return;
      this.bossPhase = 'report';
      this.bossTime = 1.8;
    }

    tick(seconds) {
      if (this.state !== 'playing' || !Number.isFinite(seconds) || seconds <= 0) return;
      // Split long frames at the event boundaries so only board time counts.
      const epsilon = 1e-9;
      const before = this.bossAt === null ? Infinity : this.bossAt - this.elapsed;
      if (seconds + epsilon >= before && this.remaining > before) {
        this.remaining -= before;
        this.elapsed = this.bossAt;
        seconds = Math.max(0, seconds - before);
        this.bossAt = null;
        this.bossPhase = 'alert';
        this.bossTime = 3;
      }
      let outcome;
      if (this.bossPhase) {
        if (seconds + epsilon < this.bossTime) {
          this.bossTime -= seconds;
          return;
        }
        seconds = Math.max(0, seconds - this.bossTime);
        outcome = this.bossPhase === 'alert' ? 'caught' : 'escaped';
        if (outcome === 'caught') this.remaining -= 5;
        this.bossPhase = null;
        this.bossTime = 0;
      }
      this.elapsed += seconds;
      this.remaining = Math.max(0, this.remaining - seconds);
      if (this.remaining === 0) this.state = 'timeout';
      return outcome;
    }

    revive() {
      if (this.state !== 'full' || this.revived) return false;
      this.slots.forEach(tile => { this.board[tile.position] = tile; });
      this.slots = [];
      this.revived = true;
      this.remaining += this.reviveSeconds;
      this.combo = 0;
      this.lastMatchAt = -Infinity;
      this.state = 'playing';
      return true;
    }

    giveUp() {
      if (this.state === 'full') this.state = 'lost';
    }
  }

  if (typeof module !== 'undefined') module.exports = { MatchGame };
  else window.SlowMatchCore = { MatchGame };
})();
