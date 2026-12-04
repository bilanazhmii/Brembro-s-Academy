const labels = {
  nis: "NIS",
  nisn: "NISN",
  nama: "Nama siswa",
  name: "Nama siswa",
  student_name: "Nama siswa",
  jenis_kelamin: "Jenis kelamin",
  gender: "Jenis kelamin",
  tempat_lahir: "Tempat lahir",
  birth_place: "Tempat lahir",
  tanggal_lahir: "Tanggal lahir",
  birth_date: "Tanggal lahir",
  agama: "Agama",
  religion: "Agama",
  asal: "Asal",
  asal_sekolah: "Asal sekolah",
  school_origin: "Asal sekolah",
  nomor_telepon: "Nomor telepon",
  phone: "Nomor telepon",
  phone_number: "Nomor telepon",
};

const privateField = /(password|secret|token|hash|credential)/i;

export function getStudentFields(record) {
  return Object.entries(record || {}).filter(([key]) => !privateField.test(key));
}

export function studentFieldLabel(key) {
  if (labels[key]) return labels[key];
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatStudentValue(key, value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "object") return JSON.stringify(value);
  if (/(tanggal|date|lahir|birth)/i.test(key)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat("id-ID", { dateStyle: "long" }).format(date);
    }
  }
  return String(value);
}

export function studentDisplayName(record) {
  return record?.nama || record?.name || record?.student_name || "Data siswa tertaut";
}

export function readableError(error, fallback) {
  const message = String(error?.message || "");
  if (/approved invitation|required|invitation/i.test(message)) {
    return "Email ini belum memiliki undangan yang disetujui sekolah. Minta wali mengirim permintaan akses terlebih dahulu.";
  }
  if (/invalid login credentials/i.test(message)) {
    return "Email atau kata sandi belum cocok. Akun harus sudah ada di Supabase Auth, emailnya terverifikasi, dan kata sandinya sama persis.";
  }
  if (/email not confirmed/i.test(message)) return "Konfirmasi email melalui tautan yang dikirim Supabase sebelum masuk.";
  if (/already registered|duplicate key|unique constraint/i.test(message)) return "Permintaan sudah tercatat. Jika alamat ini disetujui, admin akan menindaklanjuti.";
  if (/student record not found/i.test(message)) return "NIS belum dapat diverifikasi. Periksa kembali angka yang dimasukkan atau hubungi admin sekolah.";
  return message || fallback;
}
