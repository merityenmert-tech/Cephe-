# CEPHE — Kırık Hat
Cordova + three.js taktik piyade oyunu. Paket: io.cephe.game

## Yapı
- `www/` oyun (index.html, style.css, js/, assets/models/, node_modules/three)
- `config.xml` uygulama adı, sürüm (her güncellemede `version` ve `android-versionCode` artır)
- `.github/workflows/build-apk.yml` GitHub Actions ile imzalı APK

## Bir kez yapılacak: imza anahtarı
    keytool -genkeypair -v -keystore cephe.jks -alias cephe -keyalg RSA -keysize 2048 -validity 10000
Sonra Settings > Secrets > Actions: `KEYSTORE_BASE64` (`base64 -w0 cephe.jks`), `KEYSTORE_PASSWORD`, `KEY_ALIAS`.
Aynı anahtarı hep kullan, yoksa telefon güncellemeyi reddeder. Anahtarı yedekle, repoya koyma.
