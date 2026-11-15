# Security baseline — not a production certification
- Default bind: `127.0.0.1`, no DNS, no public inbound routing.
- Owner login is a high-entropy secret (min 32 chars); memory-only session with HttpOnly SameSite=Strict cookie, expiry and rotation per restart.
- Bridge tokens are separate per world, minimum 32 chars; source world derived from the secret (not request input), constant-time comparison; no public CORS.
- Writes require JSON content type and same-origin protection on browser admin endpoints.
- No arbitrary URL fetching, no outbound tool execution, no shell execution, no autonomous financial or cyber operations.
- Central knowledge enters DRAFT, approval requires evidence metadata and reviewer separation.
- All state mutations create an audit record; no silent production or publishing.
- Do not expose this prototype directly to public networks; for production add SSO/WebAuthn, a private network/proxy with TLS, a mature production DB, backups, authorization audits, limits and monitoring.
- Source-code privacy is provided by repository access controls, not by a hidden URL alone.

## اتصال بوابة الأدمن
قراءة حالة المختبر عبر رمز مخصص للخادم فقط، مختلف عن رموز العوالم. لا تخزن رموز الجسر في المتصفح أو في المستودع. يشترط الفصل على الخادم والتحقق من هوية مالك عالم الذكاء، وتوفير اتصال خاص بين الخادمين قبل اعتبار الجسر متصلًا.