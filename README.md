# 3Doctor Dashboard — สสอ.สอง

Google Apps Script Web App สำหรับดึงข้อมูล อสม. และผู้สูงอายุจาก 3doctor.hss.moph.go.th

## 🌐 URLs

| Environment | URL | Version |
|---|---|---|
| **Production** (`/exec`) | https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/exec | v68 (v4.1.0) |
| **Development** (`/dev`) | https://script.google.com/macros/s/AKfycbzqm67A6OOVDfYOQm8FmEe6NpyHz4dq4kwosrbI8Nk/dev | HEAD |

- `?page=sync` ต่อท้าย URL → Sync Console (PIN protected)
- default → Dashboard สาธารณะ

## 🚀 Deploy workflow

```bash
# 1. Push code changes
clasp push

# 2. Create new version snapshot
clasp version "vX.Y.Z - description"

# 3. Redeploy production to new version (URL ไม่เปลี่ยน)
clasp redeploy "AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0" \
  --versionNumber <NEW_VERSION> \
  --description "vX.Y.Z"
```

## 🔄 Rollback

กลับไป version ก่อนหน้า:
```bash
clasp versions                    # ดู version ทั้งหมด
clasp redeploy "<production-deployment-id>" \
  --versionNumber <LAST_WORKING_VERSION> \
  --description "rollback: bug in vX.Y.Z"
```

Git rollback:
```bash
git log --oneline --decorate
git checkout v4.1.0 -- code.gs
clasp push
```

## 📁 Project structure

```
3Doctor/
├── .clasp.json              ← clasp config (sensitive — ใน .gitignore)
├── .gitignore
├── appsscript.json          ← Apps Script manifest
├── code.gs                  ← main backend (1,420 บรรทัด — จะ split ใน refactor)
├── index.html               ← public dashboard
├── sync.html                ← sync console (PIN protected)
├── docs/
│   ├── SYSTEM_REVIEW.md
│   ├── BUG_ALL_FIX_PLAN.md
│   └── REFACTOR_PLAN.md
└── README.md                ← (ไฟล์นี้)
```

## 🔐 Secrets (เก็บใน ScriptProperties — ไม่ใน code)

```bash
# รันผ่าน Apps Script Editor → setCredentials()
# หรือถ้ามี LINE Notify token → setLINEtoken()
```

## 📚 เอกสาร

- `docs/SYSTEM_REVIEW.md` — review ทั้งระบบ 8 ด้าน
- `docs/BUG_ALL_FIX_PLAN.md` — bug ALL fix plan + log 4 รอบ recheck
- `docs/REFACTOR_PLAN.md` — refactor 5 phases (Phase 0 ทำเสร็จแล้ว)

## 🏷️ Current version

**v4.1.0** (16 Jul 2026)
- Bug ALL fix: Sync All ดึง 4 modules ครบ
- LockService: ป้องกัน concurrent writes
- Cache invalidation: dashboard update ทันทีหลัง sync UI
- Object.freeze + validateModuleRegistry + UI prompt for credentials
- Manual test: A1-A6, B1, B6, B7, C1 — ผ่านทั้งหมด
