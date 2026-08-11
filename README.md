# SLCM_CLICK

Chrome extension untuk memilih kelas target dan mengirim IRS dari tab SLCM
yang sudah siap. Extension tidak melakukan login, logout, polling periode, atau
bypass Cloudflare.

## Mulai di sini

### 1. Download extension

1. Pada halaman GitHub ini, klik **Code** → **Download ZIP**.
2. Extract ZIP. Jangan memilih file ZIP langsung saat memasang extension.
3. Buka folder hasil extract dan pastikan `manifest.json` terlihat di dalamnya.

Alternatif dengan Git:

```powershell
git clone https://github.com/Kai-GITs/SLCM_CLICK.git
```

### 2. Tambahkan ke Chrome

1. Ketik `chrome://extensions` pada address bar Chrome lalu tekan Enter.
2. Aktifkan **Developer mode** di pojok kanan atas.
3. Klik **Load unpacked**.
4. Pilih folder `SLCM_CLICK` yang berisi `manifest.json`—bukan ZIP dan bukan
   folder induknya.
5. Klik icon puzzle pada toolbar Chrome lalu pin **SLCM_CLICK**.

Setelah mengubah atau memperbarui file extension, kembali ke
`chrome://extensions` dan klik tombol reload pada kartu SLCM_CLICK.

### 3. Buka IRS melalui alamat langsung

Gunakan atau bookmark alamat berikut. Ini adalah jalur tercepat menuju halaman
pengisian IRS:

**[Buka pengisian IRS SLCM](https://slcm.ui.ac.id/akademik/pengisian-irs?optimized=true)**

```text
https://slcm.ui.ac.id/akademik/pengisian-irs?optimized=true
```

Jika belum login, SLCM dapat mengarahkan Anda ke SSO UI. Selesaikan login dan
Cloudflare secara manual. Jika setelah login Anda tidak kembali ke halaman IRS,
buka alamat langsung di atas sekali lagi.

### 4. Jalankan extension

1. Tunggu sampai daftar kelas IRS benar-benar tampil.
2. Klik icon **SLCM_CLICK**.
3. Masukkan satu target per baris dengan format:

   ```text
   CLASS_CODE-SKS
   ```

   Contoh:

   ```text
   801699-3
   786997-4
   ```

4. Klik **Centang dan kirim IRS**.

Daftar target otomatis disimpan ke `chrome.storage.local` setiap kali teks
berubah. Tombol **Simpan target** dapat dipakai untuk konfirmasi manual. Target
tetap tersedia setelah popup ditutup, extension diminimalkan, Chrome berpindah
tab/site, atau popup dibuka kembali.

Popup juga menyediakan tombol **Buka IRS** yang membuka alamat langsung tersebut
di tab baru.

Extension akan menjalankan urutan berikut:

1. memastikan tab adalah halaman pengisian IRS production;
2. menolak state periode tertutup atau Cloudflare yang belum selesai;
3. mencocokkan setiap target **hanya** dengan `class_code` persis dari href
   `/akademik/class/{class_code}` dan memvalidasi SKS yang dirender SLCM;
4. menolak dua target dari `course_code` yang sama karena state SLCM hanya dapat
   menyimpan satu kelas per mata kuliah;
5. membersihkan checkbox non-target yang sebelumnya tercentang agar pilihan
   akhir sama persis dengan daftar target;
6. mencentang target satu per satu dan memberi Vue dua giliran microtask setelah
   setiap klik—tanpa timer, sleep, network wait, atau scroll;
7. memverifikasi setiap klik langsung dan memindai ulang seluruh seleksi setelah
   render berikutnya;
8. mencari ulang lalu mengklik tombol **Kirim Pengajuan IRS** tepat sekali;
9. menunggu dialog **Konfirmasi Pengajuan IRS** secara event-driven;
10. mengklik tombol **Simpan** di dalam dialog tersebut tepat sekali;
11. mendeteksi Turnstile submit atau halaman hasil `/course-plan-done`.

Jika Turnstile muncul setelah konfirmasi, selesaikan secara manual. Extension
tidak mengklik ulang tombol pengajuan atau tombol konfirmasi.

## Mengapa target harus `class_code-SKS`?

SLCM merender kontrol sebagai native `input[type="checkbox"]`, tetapi state
pilihan disimpan per `course_code`. Artinya, dua kelas untuk mata kuliah yang
sama saling menggantikan meskipun UI memakai checkbox.

`class_code` tersedia pada tautan detail kelas. Karena itu SLCM_CLICK memakai
`class_code-SKS`, bukan hanya `course_code-SKS`, agar tidak menebak kelas ketika
sebuah mata kuliah memiliki beberapa kelas paralel.

## Perilaku fail-safe

SLCM_CLICK berhenti sebelum konfirmasi final apabila:

- halaman menampilkan **Anda tidak diizinkan mengisi IRS**;
- Cloudflare/Turnstile awal masih aktif;
- tombol final tidak ditemukan atau masih disabled;
- hanya tombol **Simpan Draf** yang tersedia;
- target tidak ditemukan, ambigu, duplikat, atau checkbox disabled;
- SKS target berbeda dari SKS yang dirender SLCM;
- dua target mengarah ke checkbox yang sama;
- dua target berasal dari `course_code` yang sama;
- pilihan non-target tercentang tetapi tidak dapat dibersihkan;
- Vue menolak/mengganti state checkbox atau struktur DOM berubah;
- ada target yang tidak tetap tercentang setelah state Vue diperbarui;
- dialog konfirmasi production tidak muncul atau struktur/teksnya berubah.

## Dasar validasi

Validasi dilakukan terhadap production dan snapshot pre-production SLCM pada
12 Agustus 2026.

| Kontrak | Production | Pre-production |
|---|---:|---:|
| Native `input[type="checkbox"]` | Dikonfirmasi lewat komponen `VCheckbox` pada bundle aktif | 3 input checkbox, 0 radio pada snapshot render |
| Tautan kelas `/class/{class_code}` | Dikonfirmasi pada bundle route aktif | Dikonfirmasi pada DOM snapshot |
| Pilihan disimpan per `course_code` | Dikonfirmasi | Dikonfirmasi |
| Payload `${class_code}-${sks}` | Dikonfirmasi | Dikonfirmasi |
| Tombol final bersyarat `submitStudyPlan`/`saveDraft` | Dikonfirmasi | Dikonfirmasi |
| Dialog `Konfirmasi Pengajuan IRS` + tombol `Simpan` | Dikonfirmasi dari komponen production aktif | Sesuai alur client |
| Turnstile `load_fill_irs` dan `submit_irs` | Dikonfirmasi | Dikonfirmasi |
| Success route `/course-plan-done` | Dikonfirmasi | Dikonfirmasi |

Saat validasi terakhir, production masih berada pada state periode tertutup,
sehingga tidak ada POST nyata yang dikirim. Kontrak form terbuka diverifikasi
dari bundle production aktif, snapshot DOM pre-production, serta simulasi DOM
production-like. Test mencakup 500 baris, urutan microtask per klik, SKS salah,
target kosong, dua kelas satu mata kuliah, pilihan lama, checkbox disabled,
penolakan state Vue, draft-only, periode tertutup, dua tahap konfirmasi,
Turnstile submit, dan pencegahan double-click.

## Privasi

- Username dan password tidak dibaca atau disimpan extension.
- Target disimpan hanya di `chrome.storage.local` pada browser Anda.
- Host permission dibatasi ke `https://slcm.ui.ac.id/akademik/*`.
- Tidak ada analytics, server eksternal, library remote, atau CAPTCHA solver.
