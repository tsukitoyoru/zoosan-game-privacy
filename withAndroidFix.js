const { withAndroidStyles, withAndroidColors } = require('@expo/config-plugins');

// styles.xml: windowBackground追加、windowSplashScreenIconSize追加
const withStyles = (config) =>
  withAndroidStyles(config, (mod) => {
    const styles = mod.modResults;

    const appTheme = styles.resources.style.find((s) => s.$.name === 'AppTheme');
    if (appTheme) {
      const items = appTheme.item || [];
      if (!items.find((i) => i.$.name === 'android:windowBackground')) {
        items.push({ $: { name: 'android:windowBackground' }, _: '@color/splashscreen_background' });
        appTheme.item = items;
      }
    }


    return mod;
  });

// colors.xml: iconBackgroundを象のピンク色に
const withColors = (config) =>
  withAndroidColors(config, (mod) => {
    const colors = mod.modResults;
    const iconBg = colors.resources.color.find((c) => c.$.name === 'iconBackground');
    if (iconBg) {
      iconBg._ = '#f5f5f0';
    }
    return mod;
  });

module.exports = (config) => withColors(withStyles(config));
