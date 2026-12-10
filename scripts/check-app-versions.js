/* global __dirname */
// Native projects are checked in, so app.json alone cannot set their versions.
// Run locally and on EAS before building to catch stale copies and counters.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const expo = json('app.json').expo;
const version = expo.version;
const build = expo.ios.buildNumber;
const equal = (actual, expected, label) => assert.equal(actual, expected, `[App versions] ${label}`);
const plist = (file, key) => read(file).match(new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`))?.[1];

assert.match(version, /^\d+\.\d+\.\d+$/, '[App versions] Expected a numeric app version');
assert.match(build, /^[1-9]\d*$/, '[App versions] Use one integer build number on both platforms');
assert(Number.isSafeInteger(Number(build)) && Number(build) <= 2100000000, '[App versions] Invalid Android build number');
equal(expo.android.versionCode, Number(build), 'Android and iOS build numbers differ');
equal(expo.ios.version, version, 'iOS app version');
equal(expo.runtimeVersion, version, 'Shared runtime');
equal(expo.ios.runtimeVersion, version, 'iOS runtime');
if (expo.android.runtimeVersion !== undefined) equal(expo.android.runtimeVersion, version, 'Android runtime');
equal(json('package.json').version, version, 'package.json version');
const lock = json('package-lock.json');
equal(lock.version, version, 'Lockfile version');
equal(lock.packages[''].version, version, 'Lockfile root package version');

for (const file of ['ios/LottiBaby/Info.plist', 'targets/widget/Info.plist']) {
  equal(plist(file, 'CFBundleShortVersionString'), version, `${file} app version`);
  equal(plist(file, 'CFBundleVersion'), build, `${file} build number`);
}
equal(plist('ios/LottiBaby/Supporting/Expo.plist', 'EXUpdatesRuntimeVersion'), version, 'Native iOS runtime');
const project = read('ios/LottiBaby.xcodeproj/project.pbxproj');
for (const [setting, expected] of [['CURRENT_PROJECT_VERSION', build], ['MARKETING_VERSION', version]]) {
  const values = [...project.matchAll(new RegExp(`${setting} = ([^;]+);`, 'g'))];
  assert(values.length > 0, `[App versions] Missing Xcode ${setting}`);
  for (const [, actual] of values) equal(actual, expected, `Xcode ${setting}`);
}
const gradle = read('android/app/build.gradle');
equal(gradle.match(/versionCode (\d+)/)?.[1], build, 'Native Android build number');
equal(gradle.match(/versionName "([^"]+)"/)?.[1], version, 'Native Android app version');
equal(read('android/app/src/main/res/values/strings.xml').match(/name="expo_runtime_version">([^<]+)/)?.[1], version, 'Native Android runtime');

const eas = json('eas.json');
equal(eas.cli.appVersionSource, 'local', 'Use the shared checked-in version');
for (const [name, profile] of Object.entries(eas.build)) {
  for (const settings of [profile, profile.ios, profile.android]) {
    assert(!settings?.autoIncrement, `[App versions] ${name} must not increment one platform independently`);
  }
}
console.log(`[App versions] App ${version}, build ${build}, runtime ${version}: iOS, Android and widget match.`);
