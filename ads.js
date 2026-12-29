(function () {
  class RewardedAds {
    constructor(platform, config, options = {}) {
      this.platform = platform;
      this.config = config;
      this.isDev = !!options.isDev;
      this.mock = options.mock;
      this.ad = null;
      this.pending = null;
      this.busy = false;
      this.lastError = null;
      if (platform && config.rewardedVideoAdUnitId) {
        if (typeof platform.createRewardedVideoAd !== 'function') {
          this.lastError = new Error('当前微信版本不支持激励视频，请升级微信');
          console.error(this.lastError);
          return;
        }
        try {
          this.ad = platform.createRewardedVideoAd({
            adUnitId: config.rewardedVideoAdUnitId
          });
          this.ad.onClose(result => {
            this.finish(!!(result && result.isEnded === true));
          });
          this.ad.onError(error => {
            this.lastError = new Error('广告暂不可用，请稍后重试');
            console.error('Rewarded video error', error);
            this.finish(false, this.lastError);
          });
        } catch (error) {
          this.lastError = new Error('广告初始化失败，请检查广告位配置');
          console.error('Rewarded video initialization failed', error);
        }
      }
    }

    get isMock() {
      return !this.ad && !this.config.rewardedVideoAdUnitId &&
        this.isDev && this.config.allowDevMockAds;
    }

    finish(completed, error) {
      if (!this.pending) return;
      const { resolve, reject } = this.pending;
      this.pending = null;
      if (error) reject(error);
      else resolve(completed);
    }

    async show() {
      if (this.busy) throw new Error('广告正在加载，请稍候');
      this.busy = true;
      try {
        if (this.isMock) {
          if (!this.mock) throw new Error('开发模拟器未配置');
          return await this.mock();
        }
        if (!this.ad) {
          throw this.lastError || new Error('尚未配置广告位，真机暂不能广告复活');
        }
        // Register completion before show(): close/error can arrive immediately.
        const closed = new Promise((resolve, reject) => {
          this.pending = { resolve, reject };
        });
        const shown = (async () => {
          try {
            await this.ad.show();
          } catch (error) {
            if (!this.pending) return;
            console.warn('Rewarded video show failed; retrying after load', error);
            try {
              await this.ad.load();
              if (this.pending) await this.ad.show();
            } catch (retryError) {
              console.error('Rewarded video load/show failed', retryError);
              this.finish(false, new Error('广告加载失败，请稍后重试'));
            }
          }
        })();
        const [completed] = await Promise.all([closed, shown]);
        return completed;
      } finally {
        this.busy = false;
      }
    }
  }

  if (typeof module !== 'undefined') module.exports = { RewardedAds };
  else window.SlowMatchAds = { RewardedAds };
})();
