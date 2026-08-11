# SLCM_CLICK

Chrome extension kecil untuk memilih kelas target dan mengirim IRS dari halaman
SLCM Akademik UI yang **sudah terbuka, sudah login, dan tidak terblokir**.

Extension ini tidak membuka Chrome baru, tidak melakukan login/logout, tidak
melakukan polling periode, dan tidak mencoba melewati Cloudflare. Seluruh aksi
terjadi pada tab SLCM production yang sedang Anda buka.

## Instalasi

1. Download atau clone folder/repository ini.
2. Buka `chrome://extensions`.
3. Aktifkan **Developer mode** di kanan atas.
4. Klik **Load unpacked**.
5. Pilih folder yang berisi `manifest.json` ini.
6. Pin extension **SLCM_CLICK** pada toolbar Chrome.

Jika halaman IRS sudah terbuka sebelum extension dipasang, reload tidak wajib.
Popup akan menginjeksi content script saat pertama dijalankan.

## Cara memakai

1. Login ke SLCM seperti biasa.
2. Buka langsung:
   `https://slcm.ui.ac.id/akademik/pengisian-irs?optimized=true`
3. Pastikan halaman daftar kelas sudah tampil dan verifikasi Cloudflare awal
   sudah selesai.
4. Klik icon **SLCM_CLICK**.
5. Masukkan daftar target. Gunakan satu target per baris dengan format:

   ```text
   CLASS_CODE-SKS
   ```

   Contoh:

   ```text
   801699-3
   786997-4
   ```

6. Klik **CENTANG + KIRIM IRS**.

Extension akan menjalankan urutan berikut:

1. memastikan tab adalah halaman pengisian IRS production;
2. menolak state periode tertutup atau Cloudflare yang belum selesai;
3. mencocokkan setiap target dengan `class_code` dari href
   `/akademik/class/{class_code}?fromNewTab=true`;
4. mencentang semua target back-to-back tanpa sleep dan tanpa scroll;
5. memastikan semua checkbox tetap tercentang;
6. mengklik tombol **Kirim Pengajuan IRS** tepat sekali;
7. menunggu dialog **Konfirmasi Pengajuan IRS**;
8. mengklik tombol **Simpan** di dalam dialog tersebut tepat sekali;
9. mendeteksi Turnstile submit atau halaman hasil `/course-plan-done`.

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
- dua target mengarah ke checkbox yang sama;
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
production-like. Test mencakup 500 baris, target ambigu, draft-only, periode
tertutup, dua tahap konfirmasi, Turnstile submit, dan pencegahan double-click.

## Privasi

- Username dan password tidak dibaca atau disimpan extension.
- Target disimpan hanya di `chrome.storage.local` pada browser Anda.
- Host permission dibatasi ke `https://slcm.ui.ac.id/akademik/*`.
- Tidak ada analytics, server eksternal, library remote, atau CAPTCHA solver.
