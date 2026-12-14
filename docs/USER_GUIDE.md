# คู่มือผู้ใช้ — 3Doctor Dashboard

คู่มือสำหรับเจ้าหน้าที่ สสอ. / รพ.สต. / อสม. ที่จะใช้งาน Dashboard

## เข้าระบบครั้งแรก

### URL ที่ได้รับจาก สสอ.
```
https://3doctor-dashboard.pages.dev
```

(เปิดด้วย Chrome / Edge / Firefox / Safari เวอร์ชันล่าสุด)

### ขั้นตอน
1. เปิด URL `https://3doctor-dashboard.pages.dev` → เห็นหน้า "ลงชื่อเข้าใช้ด้วย Google"
2. คลิกปุ่ม **"ลงชื่อเข้าใช้ด้วย Google"**
3. Browser เปลี่ยนไปหน้า Google → เลือก Gmail ของคุณ
4. เห็นหน้า "อนุญาต" → คลิก **"อนุญาต"** (App ขอเห็นอีเมลของคุณเท่านั้น)
5. ระบบกลับมาที่ `/auth/callback` เพื่อยืนยันสิทธิ์และนำเข้าสู่ Dashboard อัตโนมัติ
6. Dashboard แสดงข้อมูลตาม `ตำบล` ที่คุณรับผิดชอบ (สำหรับ `UNIT_ADMIN` / `STAFF` จะมีป้าย `PDPA` แสดงว่าระบบปกปิดชื่อส่วนบุคคลให้อัตโนมัติ)

## ครั้งต่อไปที่เข้าใช้
- เปิด URL เดิม → ใช้งานได้เลย ไม่ต้อง login ใหม่ (ภายใน 1 ชั่วโมง)
- ถ้าพ้น 1 ชั่วโมงไปแล้ว → ระบบจะให้ login ใหม่อัตโนมัติ

---

## ปัญหาที่พบบ่อย + วิธีแก้

### ❌ ขึ้น "script.google.com ปฏิเสธการเชื่อมต่อ"

**สาเหตุ**: เปิดลิงก์ Apps Script `/exec` เก่าโดยตรงใน browser ที่มีหลาย Gmail accounts

**วิธีแก้** (แนะนำวิธีที่ 1):

#### วิธีที่ 1 — เปิดผ่าน Production URL (แนะนำ)
เปิดใช้งานผ่านหน้าเว็บหลักโดยตรง (ไม่มีปัญหา multi-account ของ Google Apps Script iframe):
```
https://3doctor-dashboard.pages.dev
```

#### วิธีที่ 2 — ใช้ Incognito (หากจำเป็นต้องเปิดลิงก์ `/exec`)
1. เปิด Incognito (Ctrl+Shift+N ใน Chrome)
2. Sign in Gmail ของคุณ (account เดียว)
3. เปิด URL dashboard
4. ครั้งนี้ Google จะใช้ account เดียวที่ sign in ไว้ → ไม่มีปัญหา

#### วิธีที่ 3 — Sign out ของ account อื่น
1. ไป [accounts.google.com](https://accounts.google.com)
2. Sign out ของทุก account ยกเว้น account ที่จะใช้
3. เปิด `https://3doctor-dashboard.pages.dev` ใหม่

---

### ❌ "ไม่สามารถเข้าสู่ระบบได้: user not authorized"

**สาเหตุ**: Email ของคุณยังไม่อยู่ใน USERS sheet ของระบบ

**วิธีแก้**: ติดต่อ สสอ. (เจ้าหน้าที่สาธารณสุขอำเภอสอง) เพื่อขอเพิ่ม email ในระบบ

---

### ❌ "ไม่สามารถเข้าสู่ระบบได้: user inactive"

**สาเหตุ**: Email อยู่ใน USERS sheet แต่ admin ตั้งค่า `active=false`

**วิธีแก้**: ติดต่อ สสอ. เพื่อ activate account

---

### ❌ "Access blocked: App not verified" / "การเข้าถึงถูกบล็อก"

**สาเหตุ**: Email ของคุณยังไม่อยู่ใน "Test users" ของ Google OAuth consent screen

**วิธีแก้**: ติดต่อ สสอ. — admin ต้องเพิ่ม email ใน Google Cloud Console → OAuth consent screen → Test users

---

### ❌ "Session หมดอายุ — กรุณาลงชื่อเข้าใช้ใหม่"

**สาเหตุ**: ไม่ได้ใช้งานเกิน 1 ชั่วโมง (session TTL)

**วิธีแก้**: คลิก "ลงชื่อเข้าใช้ด้วย Google" อีกครั้ง

---

### ❌ Dashboard ว่างเปล่า (ไม่มีข้อมูล)

**สาเหตุ**: อาจจะยังไม่ได้ sync ข้อมูลจาก 3doctor หรือคอลัมน์ `tambon` ใน `USERS` sheet ของคุณยังไม่ถูกตั้งค่า (ระบบ fail-closed จะไม่แสดงข้อมูลหากไม่มี `tambon` เพื่อป้องกันข้อมูลรั่วไหล)

**วิธีแก้**: ติดต่อ สสอ. เพื่อตรวจสอบ
- ข้อมูลล่าสุด sync เมื่อไร
- ค่า `tambon` ของคุณใน `USERS` sheet ถูกตั้งไว้และสะกดตรงกับคอลัมน์ `ตำบล` ในข้อมูลหรือไม่

---

## คำถามที่พบบ่อย

### ❓ ทำไมต้อง login ด้วย Google?

เพื่อระบุตัวตนว่าเป็นใคร → ระบบจะได้แสดงเฉพาะข้อมูล `ตำบล` ที่คุณรับผิดชอบ และปกปิดชื่อส่วนบุคคลฝั่งเซิร์ฟเวอร์ (PDPA compliance) สำหรับบัญชีที่ไม่ใช่ `SUPER_ADMIN`

### ❓ ข้อมูลของฉันจะถูกเก็บไหม?

Google ส่งเฉพาะ email ของคุณมาที่ระบบ — ไม่มี password ไม่มี access token ถาวร
- Email เก็บใน `USERS` sheet (admin ดูแล)
- Login history เก็บใน `AUDIT_LOG` sheet (`timestamp`, `email`, `scope`, `action`, `details`)
- Session token เก็บชั่วคราวใน `sessionStorage` ของแท็บ browser และฝั่งเซิร์ฟเวอร์ (TTL 1 ชม. แบบ rolling)

### ❓ ใช้หลายเครื่องได้ไหม?

ได้ — login แยก per browser session
- เครื่องละ 1 session
- 1 ชม.หลัง login ล่าสุด → ต้อง login ใหม่

### ❓ ใช้มือถือได้ไหม?

ได้ — browser สมัยใหม่ทุกตัว (Chrome, Safari บน iOS; Chrome บน Android)
- แนะนำใช้ over Wi-Fi (data usage ปกติของ dashboard)
- หน้าจอมือถือจะแสดงผลแบบ responsive

---

## ติดต่อสนับสนุน

หากมีปัญหาที่ไม่อยู่ในรายการข้างต้น:
- ติดต่อ สสอ. อำเภอสอง จังหวัดแพร่
- แจ้ง error message + screenshot + เวลาที่เจอปัญหา

---

## เอกสารที่เกี่ยวข้อง

- [README.md](../README.md) — ภาพรวมระบบและ URLs
- [PRODUCT.md](../PRODUCT.md) — ภาพรวมโมดูล dashboard และสิทธิ์ตามบทบาท
- [GLOSSARY.md](../GLOSSARY.md) — คำศัพท์เฉพาะด้านและโครงสร้างข้อมูล
- [docs/ADMIN_GUIDE.md](ADMIN_GUIDE.md) — คู่มือสำหรับผู้ดูแลระบบ (`SUPER_ADMIN`)
