📄 Product Requirement Document (PRD)
Aplikasi Pencatatan Keuangan (Finance Tracker) dengan Telegram & OCR
________________________________________
1. Overview
Aplikasi ini adalah sistem pencatatan keuangan yang memungkinkan pengguna mencatat pemasukan dan pengeluaran secara manual, melalui Telegram, maupun otomatis melalui scan struk (OCR).
Tujuan utama:
•	Mempermudah pencatatan transaksi
•	Otomatisasi input data
•	Menyediakan laporan keuangan yang mudah dipahami
Target pengguna:
•	Individu (personal finance)
•	UMKM
________________________________________
2. Goals & Success Metrics
Goals:
•	Meningkatkan konsistensi pencatatan keuangan
•	Mengurangi kehilangan data transaksi
•	Memberikan insight finansial
Success Metrics:
•	Daily Active Users (DAU)
•	Jumlah transaksi per user
•	Aktivasi Telegram integration
•	Retention rate bulanan
________________________________________
3. User Persona
1. Personal User
•	Usia 20–40
•	Sering lupa mencatat pengeluaran
•	Butuh solusi cepat dan simpel
2. UMKM Owner
•	Butuh pencatatan cashflow sederhana
•	Ingin laporan cepat tanpa sistem kompleks
________________________________________
4. Features
4.1 Transaction Management
User dapat:
•	Menambah transaksi (income / expense)
•	Edit dan hapus transaksi
Field:
•	amount
•	type (income/expense)
•	category
•	date
•	note
________________________________________
4.2 OCR Receipt Scan
User dapat upload foto struk.
Flow:
1.	Upload image
2.	OCR processing
3.	Extract data
4.	User confirmation
5.	Save transaction
________________________________________
4.3 Telegram Integration
Fitur:
•	Input transaksi via chat
•	Notifikasi harian
•	Laporan bulanan
Contoh command:
```
makan 25000
gaji 5000000
```
________________________________________
4.4 Reports
Jenis laporan:
•	Harian
•	Mingguan
•	Bulanan
Isi laporan:
•	Total income
•	Total expense
•	Breakdown kategori
________________________________________
4.5 Categories
•	Default categories tersedia
•	User bisa create/update/delete kategori
________________________________________
4.6 Dashboard
Menampilkan:
•	Total saldo
•	Pengeluaran bulan berjalan
•	Grafik tren
________________________________________
5. User Flow
5.1 Manual Input
```
Login → Add Transaction → Input Data → Save
```
5.2 OCR Flow
```
Upload Image → OCR → Extract → Confirm → Save
```
5.3 Telegram Flow
```
Connect → Send Message → Parse → Save → Confirm
```
________________________________________
6. Functional Requirements
ID	Description
FR-01	User dapat register & login
FR-02	CRUD transaksi
FR-03	OCR membaca struk
FR-04	Integrasi Telegram
FR-05	Generate laporan
FR-06	Penyimpanan data aman
________________________________________
7. Non-Functional Requirements
•	Response time < 2 detik
•	Availability 99%
•	Secure authentication (JWT / OAuth)
•	Mobile-friendly
________________________________________
8. System Flow (High Level)
Transaction Flow
```
Start → Input (Manual/OCR) → Validation → Save DB → End
```
Telegram Flow
```
User → Bot → Parsing → Save → Response
```
Reporting Flow
```
Cron Job → Aggregate Data → Generate Report → Send Telegram
```
________________________________________
9. Database Schema
users
```sql
id (UUID, PK)
name
email
password_hash
created_at
```
categories
```sql
id (UUID, PK)
user_id (FK)
name
type
created_at
```
transactions
```sql
id (UUID, PK)
user_id (FK)
category_id (FK)
amount
type
transaction_date
note
source
created_at
```
receipts
```sql
id (UUID, PK)
user_id (FK)
image_url
extracted_text
total_amount
transaction_id (FK)
created_at
```
telegram_accounts
```sql
id (UUID, PK)
user_id (FK)
telegram_user_id
username
is_active
created_at
```
reports
```sql
id (UUID, PK)
user_id (FK)
month
year
total_income
total_expense
report_json
created_at
```
________________________________________
10. ERD (Mermaid)
```mermaid
erDiagram
USERS ||--o{ TRANSACTIONS : has
USERS ||--o{ CATEGORIES : has
USERS ||--|| TELEGRAM_ACCOUNTS : has
USERS ||--o{ RECEIPTS : has
USERS ||--o{ REPORTS : has

CATEGORIES ||--o{ TRANSACTIONS : categorizes
TRANSACTIONS ||--o| RECEIPTS : has
```
________________________________________
11. Tech Stack
•	Backend: Node.js / FastAPI
•	Frontend: React / Vue
•	Mobile: Flutter (optional)
•	Database: PostgreSQL
•	OCR: Google Vision API / Tesseract
•	Integration: Telegram Bot API
________________________________________
12. Risks
Risk	Mitigation
OCR tidak akurat	User confirmation
User malas input	Telegram shortcut
Data sensitif	Encryption
________________________________________
13. Future Enhancements
•	AI auto categorization
•	Budgeting & alert
•	Export Excel/PDF
•	Multi-user support
•	Integrasi bank API
________________________________________
END OF PRD
```

