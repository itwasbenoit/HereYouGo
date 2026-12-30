// What search results and link previews say about the home page, per language. Pure data, read by the build (build/toolPages.ts).
// Every language has its own /xx/ page. A language in DRAFT still works but is kept out of search: noindex, no hreflang, not in the sitemap.
import type { LocaleCode } from './locales.ts'

export interface HomeMeta { title: string; description: string; /** the one-line promise, for image alt text */ alt: string }

export const HOME_META: Record<LocaleCode, HomeMeta> = {
  en: { title: 'HereYouGo: Private file converter that never uploads', description: 'Free file converter that runs entirely in your browser. No uploads, no accounts, no limits.', alt: 'Convert anything. It never leaves your device.' },
  es: { title: 'HereYouGo: convertidor de archivos privado que nunca sube nada', description: 'Convertidor de archivos gratis que funciona por completo en tu navegador. Sin subidas, sin cuentas, sin límites.', alt: 'Convierte lo que quieras. Nunca sale de tu dispositivo.' },
  pt: { title: 'HereYouGo: conversor de arquivos privado que nunca envia nada', description: 'Conversor de arquivos gratuito que funciona inteiramente no seu navegador. Sem envios, sem contas, sem limites.', alt: 'Converta qualquer coisa. Nada sai do seu dispositivo.' },
  fr: { title: 'HereYouGo : convertisseur de fichiers privé, sans aucun envoi', description: 'Convertisseur de fichiers gratuit qui fonctionne entièrement dans votre navigateur. Aucun envoi, aucun compte, aucune limite.', alt: 'Convertissez tout. Rien ne quitte votre appareil.' },
  de: { title: 'HereYouGo: privater Dateikonverter ohne Upload', description: 'Kostenloser Dateikonverter, der komplett in deinem Browser läuft. Kein Upload, kein Konto, keine Limits.', alt: 'Konvertiere alles. Es verlässt nie dein Gerät.' },
  it: { title: 'HereYouGo: convertitore di file privato che non carica nulla', description: 'Convertitore di file gratuito che funziona interamente nel browser. Nessun caricamento, nessun account, nessun limite.', alt: 'Converti qualsiasi cosa. Non lascia mai il tuo dispositivo.' },
  id: { title: 'HereYouGo: konverter file pribadi yang tidak pernah mengunggah', description: 'Konverter file gratis yang berjalan sepenuhnya di browsermu. Tanpa unggahan, tanpa akun, tanpa batas.', alt: 'Konversi apa saja. Tidak pernah keluar dari perangkatmu.' },
  tr: { title: 'HereYouGo: hiçbir şey yüklemeyen özel dosya dönüştürücü', description: 'Tamamen tarayıcınızda çalışan ücretsiz dosya dönüştürücü. Yükleme yok, hesap yok, sınır yok.', alt: 'Her şeyi dönüştür. Cihazından asla çıkmaz.' },
  pl: { title: 'HereYouGo: prywatny konwerter plików, który niczego nie wysyła', description: 'Darmowy konwerter plików działający w całości w przeglądarce. Bez wysyłania plików, bez kont, bez limitów.', alt: 'Konwertuj wszystko. Nic nie opuszcza Twojego urządzenia.' },
  nl: { title: 'HereYouGo: privé bestandsconverter die niets uploadt', description: 'Gratis bestandsconverter die volledig in je browser draait. Geen uploads, geen accounts, geen limieten.', alt: 'Converteer alles. Het verlaat je apparaat nooit.' },
  vi: { title: 'HereYouGo: trình chuyển đổi tệp riêng tư, không bao giờ tải lên', description: 'Trình chuyển đổi tệp miễn phí chạy hoàn toàn trong trình duyệt của bạn. Không tải lên, không tài khoản, không giới hạn.', alt: 'Chuyển đổi mọi thứ. Không bao giờ rời khỏi thiết bị của bạn.' },
  ru: { title: 'HereYouGo: приватный конвертер файлов, который ничего не загружает', description: 'Бесплатный конвертер файлов, который работает прямо в браузере. Без загрузки на сервер, без регистрации, без ограничений.', alt: 'Конвертируйте что угодно. Файлы никогда не покидают ваше устройство.' },
  uk: { title: 'HereYouGo: приватний конвертер файлів, що нічого не завантажує', description: 'Безкоштовний конвертер файлів, що працює повністю у вашому браузері. Без завантаження на сервер, без облікових записів, без обмежень.', alt: 'Конвертуйте що завгодно. Файли ніколи не залишають ваш пристрій.' },
  ja: { title: 'HereYouGo: アップロードしないプライベートなファイル変換', description: 'ブラウザの中だけで動く無料のファイル変換ツール。アップロードなし、アカウント不要、制限なし。', alt: 'なんでも変換。ファイルはデバイスの外に出ません。' },
  ko: { title: 'HereYouGo: 업로드하지 않는 프라이빗 파일 변환기', description: '브라우저 안에서만 작동하는 무료 파일 변환기. 업로드 없음, 계정 없음, 제한 없음.', alt: '무엇이든 변환하세요. 파일은 기기 밖으로 나가지 않습니다.' },
  'zh-hans': { title: 'HereYouGo：绝不上传的私密文件转换器', description: '完全在浏览器中运行的免费文件转换器。无需上传，无需账号，没有限制。', alt: '转换任何文件，文件绝不离开你的设备。' },
  'zh-hant': { title: 'HereYouGo：絕不上傳的私密檔案轉換器', description: '完全在瀏覽器中執行的免費檔案轉換器。無需上傳，無需帳號，沒有限制。', alt: '轉換任何檔案，檔案絕不離開你的裝置。' },
}

/** Languages whose translation is a first draft: their page exists and works, but search engines are not pointed at it until a native speaker has read it. Add a code here to unpublish it; empty = all published. */
export const DRAFT: readonly LocaleCode[] = []
