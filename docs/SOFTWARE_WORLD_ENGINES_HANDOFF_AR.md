# تسليم بيئة محركات عالم البرمجيات المعزولة داخل عالم الذكاء (`Jenan21/-JENAN-INTELLIGENCE-WORLD`)

## 1. الهيكل المعزول (`Bulkhead Isolated Worker Pools`)
يعمل عالم الذكاء كمحرك تنفيذي مركزي عديم الحالة (**صفر بيانات عملاء، صفر وصول لخزنة المالك أو الأكاديمية، مسح فوري للملفات المؤقتة `?consume=1`**)، ويخدم عالم البرمجيات (`world="software"`) عبر بيئتين مستقلتين:

| البيئة المعزولة | المنفذ الافتراضي | المحركات المركّبة | إجمالي العمليات |
|---|---|---|---|
| **بيئة محركات البرمجيات (`software`)** | `4321` | `pdf`, `sheets`, `docs`, `files`, `clean` | 50 عملية حقيقية |
| **بيئة محركات التصميم والهوية (`design`)** | `4322` | `creative`, `brand`, `brochure`, `documents` | 11 عملية حقيقية |
| **بيئة محركات التسويق (`marketing`)** | `4323` | `social`, `ads`, `web` | محظورة (`403`) على عالم البرمجيات |

## 2. تفاصيل محركات بيئة البرمجيات (`src/engines/software/`)
1. **`pdf` (`pdf-engine.mjs`)**: `inspect`, `merge`, `split`, `extractPages`, `deletePages`, `reorderPages`, `rotatePages`, `compress`, `imagesToPdf`, `watermark`, `numberPages`, `textToPdf`, `capabilities`.
2. **`sheets` (`sheets-engine.mjs` — `decimal.js`)**: `parse`, `inspect`, `create`, `merge`, `split`, `toCsv`, `fromCsv`, `toJson`, `fromJson`, `clean`, `toPdf`.
3. **`docs` (`docs-engine.mjs`)**: `parse`, `create`, `fromMarkdown`, `merge`, `toHtml`, `toMarkdown`, `toText`, `toPdf`.
4. **`files` (`files-engine.mjs` + `zip-guard.mjs`)**: `zipCreate`, `zipInspect`, `zipExtract`, `imageConvert`, `imageBatch`, `qrGenerate`, `textDiff`, `fileIntegrity` (`SHA-256/512` + `Magic-Bytes` + `RLO`), `fileCompare`, `dataFormat`.
5. **`clean` (`clean-hygiene-engine.mjs`)**: `contactsAudit`, `contactsApply` (`Zero-False-Merge` + `.vcf`/`.csv` + نسخة التراجع)، `privacyAuditApp`, `familyLockEvaluate`, `familySafeSearch`, `familyGeofenceEvaluate`, `familyUnknownContacts`, `platformCapabilities`.

## 3. التشغيل الإنتاجي
```bash
npm run start:pools:all
# أو عبر Docker المعزول:
docker compose -f deploy/docker-compose.isolated-pools.yml up -d
```
