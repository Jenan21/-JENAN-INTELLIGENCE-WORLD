# دليل الاستضافة السيادية المجانية 100% (`0.00 ريال/شهرياً`) لجميع عوالم جنان برو

تشغّل هذه الحزمة **جميع العوالم + قواعد البيانات المنفصلة + عالم الذكاء والروبوتات 24/7** على خادم **Oracle Cloud Always Free** (منطقة **جدة** أو **دبي** — مجاني للأبد: 4 أنوية، 24 GB RAM، 200 GB تخزين) مع **Cloudflare Tunnel Free** — **بصفر فواتير شهرية لـ Vercel أو قواعد البيانات أو APIs.**

## ما الذي يعمل تلقائياً داخل هذه الحزمة؟
| الخدمة | المنفذ المحلي (Loopback فقط) | النطاق عبر Cloudflare Tunnel | قاعدة البيانات المعزولة |
|---|---|---|---|
| **عالم الذكاء + الحراسة 24/7** | `127.0.0.1:4317` | `intel-bridge.jenanpro.sa` *(محمي بـ Cloudflare Access)* | SQLite سيادية مشفّرة بـ AES-256-GCM |
| **البوابة وحلول الأعمال** | `127.0.0.1:3001` | `jenanpro.sa` / `biz.jenanpro.sa` | `jenan_business` + `jenan_identity` |
| **عالم البرمجيات** | `127.0.0.1:3002` | `tools.jenanpro.sa` | `jenan_software` + `jenan_identity` |
| **عالم الخريطة المستقل** | `127.0.0.1:3003` | `map.jenanpro.sa` / `maps.jenanpro.sa` | `jenan_map` (PostGIS) + `jenan_identity` |

## خطوات التشغيل (دقيقتان)

### 1. إنشاء خادم Oracle Cloud Always Free (جدة أو دبي)
- اختر صورة **Ubuntu 24.04** ومقاس **VM.Standard.A1.Flex** (4 OCPU · 24 GB RAM · 200 GB Boot Volume) — مجاني دائم.

### 2. تشغيل أمر الإعداد الموحّد (سطر واحد)
```bash
git clone https://github.com/Jenan21/-JENAN-INTELLIGENCE-WORLD.git /opt/jenan/-JENAN-INTELLIGENCE-WORLD
sudo bash /opt/jenan/-JENAN-INTELLIGENCE-WORLD/scripts/zero-cost-oracle-setup.sh
```
يقوم السكريبت تلقائياً بـ:
- تثبيت Docker وNode.js 22، وسحب `jenanbiz1-git` و`jenan-map-world`.
- توليد كلمات مرور ومفاتيح تشفير وبيانات مناعة العوالم **مستقلة لكل عالم** خارج مستودعات Git في `/etc/jenan/zero-cost-all-worlds.env` (`chmod 600`، لا تُطبع أبداً).
- إنشاء القواعد الأربعة المنفصلة (`identity`, `business`, `software`, `map+PostGIS`) وتشغيل العوالم + الحراسة 24/7.

### 3. ربط النطاقات مجاناً عبر Cloudflare Tunnel Free
1. انسخ القالب `deploy/cloudflare/cloudflared-all-worlds.template.yml` إلى `deploy/cloudflare/cloudflared-all-worlds.yml` وضع معرّف النفق.
2. ضع ملف اعتماد النفق في `deploy/cloudflare/tunnel-credentials.json` (`chmod 600`).
3. أعد تشغيل الأمر نفسه:
```bash
sudo bash /opt/jenan/-JENAN-INTELLIGENCE-WORLD/scripts/zero-cost-oracle-setup.sh
```
وسيُربط `jenanpro.sa` و`tools.jenanpro.sa` و`map.jenanpro.sa` و`intel-bridge.jenanpro.sa` فوراً بشهادة SSL مجانية ودون فتح أي منفذ عام على الخادم.

## إنتاج أي عدد من الروبوتات المخصّصة حسب رغبتك (`0.00 ريال`)
من داخل لوحة مركز الذكاء (`/admin/intelligence` أو `public/index.html`):
1. انتقل لقسم **«إنتاج روبوت مخصّص جديد حسب رغبتك (0.00 ريال)»**.
2. اختر السرب (أو وسّع مجلس المدراء بزر التوسعة)، اختر الدور الوظيفي (إشراف، مراقبة، صيانة، أمن، برمجة، تصميم، تسويق...)، واكتب اسم الروبوت ومهمته.
3. اضغط **«إنتاج وتأهيل الروبوت فوراً (0.00 ريال)»** — يُصنَّع الروبوت فوراً، يُقيّد بدستور صفر تكلفة، ويُعتمَد تلقائياً في الأكاديمية ويبدأ العمل داخل السرب بلا حدود عددية.
