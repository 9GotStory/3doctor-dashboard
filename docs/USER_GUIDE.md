# คู่มือผู้ใช้ — 3Doctor Dashboard

คู่มือสำหรับเจ้าหน้าที่ สสอ. / รพ.สต. / อสม. ที่จะใช้งาน Dashboard

## เข้าระบบครั้งแรก

### URL ที่ได้รับจาก สสอ.
```
https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/exec
```

(เปิดด้วย Chrome / Edge / Firefox / Safari เวอร์ชันล่าสุด)

### ขั้นตอน
1. เปิด URL → เห็นหน้า "ลงชื่อเข้าใช้ด้วย Google"
2. คลิกปุ่ม **"ลงชื่อเข้าใช้ด้วย Google"**
3. Browser เปลี่ยนไปหน้า Google → เลือก Gmail ของคุณ
4. เห็นหน้า "อนุญาต" → คลิก **"อนุญาต"** (App ขอเห็นอีเมลของคุณเท่านั้น)
5. เห็นหน้า "การยืนยันตัวตนเสร็จสมบูรณ์" → คลิกปุ่ม **"เข้าสู่ Dashboard →"**
6. Dashboard แสดงข้อมูล

## ครั้งต่อไปที่เข้าใช้
- เปิด URL เดิม → ใช้งานได้เลย ไม่ต้อง login ใหม่ (ภายใน 1 ชั่วโมง)
- ถ้าพ้น 1 ชั่วโมงไปแล้ว → ระบบจะให้ login ใหม่อัตโนมัติ

---

## ปัญหาที่พบบ่อย + วิธีแก้

### ❌ ขึ้น "script.google.com ปฏิเสธการเชื่อมต่อ"

**สาเหตุ**: คุณมีหลาย Gmail accounts ใน browser และเลือก account ที่ไม่ใช่ account 0

**วิธีแก้** (เลือกอย่างใดอย่างหนึ่ง):

#### วิธีที่ 1 — เปิด URL แบบระบุ account
ลองเปิด URL ต่อไปนี้ทีละอัน จนกว่าจะได้ผล:
```
https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/u/0/exec
https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/u/1/exec
https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/u/2/exec
```

#### วิธีที่ 2 — ใช้ Incognito (แนะนำ)
1. เปิด Incognito (Ctrl+Shift+N ใน Chrome)
2. Sign in Gmail ของคุณ (account เดียว)
3. เปิด URL dashboard
4. ครั้งนี้ Google จะใช้ account เดียวที่ sign in ไว้ → ไม่มีปัญหา

#### วิธีที่ 3 — Sign out ของ account อื่น
1. ไป [accounts.google.com](https://accounts.google.com)
2. Sign out ของทุก account ยกเว้น account ที่จะใช้
3. เปิด URL dashboard ใหม่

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

**สาเหตุ**: อาจจะยังไม่ได้ sync ข้อมูลจาก 3doctor หรือ unit_code ของคุณยังไม่ถูกตั้ง

**วิธีแก้**: ติดต่อ สสอ. เพื่อตรวจสอบ
- ข้อมูลล่าสุด sync เมื่อไร
- unit_code ของคุณตรงกับใน UNITS sheet หรือไม่

---

## คำถามที่พบบ่อย

### ❓ ทำไมต้อง login ด้วย Google?

เพื่อระบุตัวตนว่าเป็นใคร → ระบบจะได้แสดงเฉพาะข้อมูล รพ.สต. ที่คุณรับผิดชอบ (PDPA compliance)

### ❓ ข้อมูลของฉันจะถูกเก็บไหม?

Google ส่งเฉพาะ email ของคุณมาที่ระบบ — ไม่มี password ไม่มี access token ถาวร
- Email เก็บใน USERS sheet (admin ดูแล)
- Login history เก็บใน AUDIT_LOG sheet (timestamp + email + action)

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
