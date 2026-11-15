# JENAN INTELLIGENCE WORLD | عالم الذكاء

**Private local-first foundation — v0.1.0.** A standalone codebase, not an extension of the JENAN PRO Business World repository. **Not deployed, not connected to production, not a running AI robot fleet.**

## Scope implemented
- Local-only Arabic owner dashboard with a login boundary and audit log. Knowledge approval requires a separate reviewer credential.
- Shared world-bridge contract for receiving task/manufacturing orders and returning approved results; per-world credentials and isolation.
- Sales → tasks / manufacturing → academy / quality → delivery tracking with explicit transitions.
- Central knowledge intake in `DRAFT`, manual review and approval gates, without leaking knowledge across worlds.
- Read-only catalogue of **682 gene specifications and 475 robot blueprints** supplied in V1/V2/V3; these are research designs, **not executable genes or robots**.
- Genetic experiment **proposals** and parent lineage (no autonomous execution or unrestricted mutation).
- Local SQLite for *development only*. Production requires a managed database, backups, migrations and audited access.
- No GitHub Actions workflow is enabled to avoid consuming CI billing limits.
- No external network automation, scraping, trading, cyber operations, or funds movement. Nothing auto-runs when an order is submitted.

## Run locally
Requires Node.js 22.13+; no npm dependencies, no external model or coding subscription.

```bash
export JENAN_OWNER_SECRET="$(openssl rand -hex 32)"
export JENAN_REVIEWER_SECRET="$(openssl rand -hex 32)"
export JENAN_WORLD_TOKENS_JSON="{\"business\":\"$(openssl rand -hex 32)\"}"
npm test
npm run verify:catalog
npm start
```

Open **http://127.0.0.1:4317** on the same computer, enter the owner secret and explore. The server deliberately binds loopback by default and has **no public domain**. Do not expose this demo server to the internet. Secrets must never be committed.

### Bridge example (from a trusted integration service)
```http
POST /api/bridge/orders
Authorization: Bearer <business-world-secret>
Content-Type: application/json

{"idempotencyKey":"business-req-001","kind":"TASK","title":"إعداد إعلان تسويقي","description":"طلب تجريبي","priority":"NORMAL"}
```

Independent reviewer endpoint: `POST /api/reviewer/knowledge/review` with `Authorization: Bearer <reviewer-secret>` and body `{"knowledgeId":"...","decision":"APPROVED"}`.

Results for that world: `GET /api/bridge/results` with the same token. The world identity comes **only** from the authenticated token, never from an untrusted body field.

### Development status
| Subsystem | Phase |
|---|---|
| World bridge, request intake, workflow, delivery | Working local prototype |
| Owner dashboard, local auth & audit | Working local prototype |
| Knowledge drafts / review / approval | Working local prototype |
| Gene catalog / experiment proposal | Working local prototype |
| Real robot manufacture & AI models | Not implemented |
| Academy courses & exams | Workflow placeholder only |
| Encryption research / production infrastructure | Not implemented |
| Private deployment / inter-world network | Not connected |

See `docs/ARCHITECTURE_AR.md` and `docs/SECURITY.md`.


## بوابة المالك من أدمن حلول الأعمال (Bridge v0.2)

هناك واجهة قراءة إدارية خاصة: `GET /api/bridge/owner/overview`. تتطلب ترويسة
`Authorization: Bearer <JENAN_PORTAL_BRIDGE_SECRET>` وهي مختلفة عن مفاتيح العوالم
وحساب المالك المحلي. تعرض حالة المكونات وأعدادًا حقيقية وطلبات مختصرة، **ولا تقبل
أي تعديل**. تُستدعى من خادم حلول الأعمال فقط، وليس من المتصفح. لا تُمنح
أي صلاحية للبوابة عبر جلسة المستخدم دون تحقق حلول الأعمال من هوية المالك.

- يُضبط `JENAN_PORTAL_BRIDGE_SECRET` كقيمة عشوائية مستقلة في البيئتين.
- يبقى المختبر محليًا/على شبكة خاصة دون نطاق عام.
- ربط بيئتين بعيدتين يحتاج قناة شبكة خاصة تسمح لخادم حلول الأعمال
  بالوصول إلى خدمة المختبر؛ **وجود الشيفرة وحده لا ينشئ هذه الشبكة**.
- كل عالم جديد يحتاج مفتاحه الخاص في `JENAN_WORLD_TOKENS_JSON`،
  وليس حق دخول المالك أو حق قراءة بيانات العوالم الأخرى.
- لا تضع المفتاح أو عنوان الخدمة في متغيرات `NEXT_PUBLIC_*` أو في ملفات المستودع.