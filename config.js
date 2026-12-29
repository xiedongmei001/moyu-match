(function () {
  const config = {
    // Replace with an approved rewarded-video ad unit from your own account.
    rewardedVideoAdUnitId: '',
    allowDevMockAds: true,
    roundSeconds: 45,
    reviveSeconds: 15
  };
  if (typeof module !== 'undefined') module.exports = config;
  else window.SlowMatchConfig = config;
})();
