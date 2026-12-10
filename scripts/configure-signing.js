// Switches the generated Android release build to your own keystore when the
// ANDROID_KEYSTORE_PATH / ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_ALIAS /
// ANDROID_KEY_PASSWORD environment variables are set. Without them the
// release APK is signed with the template's debug key (installable, but anyone
// could produce an "update" with that key – use your own for real families).
const fs = require('fs');
const path = require('path');

const { ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD } = process.env;
const gradlePath = path.join(__dirname, '..', 'android', 'app', 'build.gradle');

if (!ANDROID_KEYSTORE_PATH || !ANDROID_KEYSTORE_PASSWORD || !ANDROID_KEY_ALIAS || !ANDROID_KEY_PASSWORD) {
  console.log('configure-signing: keystore env not set – release APK will use the debug key.');
  process.exit(0);
}
if (!fs.existsSync(ANDROID_KEYSTORE_PATH)) {
  console.error(`configure-signing: keystore not found at ${ANDROID_KEYSTORE_PATH}`);
  process.exit(1);
}

let gradle = fs.readFileSync(gradlePath, 'utf8');
if (gradle.includes('signingConfigs.release')) {
  console.log('configure-signing: already configured');
  process.exit(0);
}

const releaseConfig = `
        release {
            storeFile file(System.getenv('ANDROID_KEYSTORE_PATH'))
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }`;

const before = gradle;
// 1. add a release signing config after the debug one
gradle = gradle.replace(/(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/, `$1${releaseConfig}`);
// 2. point the release build type at it
gradle = gradle.replace(/(release\s*\{[^{}]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');

if (gradle === before || !gradle.includes('signingConfig signingConfigs.release')) {
  console.error('configure-signing: could not patch android/app/build.gradle (template changed?)');
  process.exit(1);
}
fs.writeFileSync(gradlePath, gradle);
console.log('configure-signing: release build will be signed with your keystore.');
