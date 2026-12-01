const sidebar = document.querySelector("#sidebar");
const menuButton = document.querySelector(".mobile-menu");
const searchInput = document.querySelector("#catalog-search");
const rows = [...document.querySelectorAll(".area-row")];
const emptyMessage = document.querySelector("#search-empty");
const accountButton = document.querySelector("#account-button");
const authDialog = document.querySelector("#auth-dialog");
const authClose = document.querySelector("#auth-close");
const authForm = document.querySelector("#auth-form");
const authEmail = document.querySelector("#auth-email");
const authPassword = document.querySelector("#auth-password");
const authSubmit = document.querySelector("#auth-submit");
const authMessage = document.querySelector("#auth-message");
const authTitle = document.querySelector("#auth-title");
const authIntro = document.querySelector("#auth-intro");
const authModeNote = document.querySelector("#auth-mode-note");
const authModeSwitch = document.querySelector("#auth-mode-switch");
const accountPanel = document.querySelector("#account-panel");
const accountEmail = document.querySelector("#account-email");
const authSignout = document.querySelector("#auth-signout");
const courseStatus = document.querySelector("#course-status");
const courseList = document.querySelector("#course-list");

let supabase = null;
let currentUser = null;
let authMode = "sign-in";

function closeMenu() {
  sidebar.classList.remove("open");
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.setAttribute("aria-label", "Buka navigasi");
}

menuButton.addEventListener("click", () => {
  const isOpen = menuButton.getAttribute("aria-expanded") === "true";
  sidebar.classList.toggle("open", !isOpen);
  menuButton.setAttribute("aria-expanded", String(!isOpen));
  menuButton.setAttribute("aria-label", isOpen ? "Buka navigasi" : "Tutup navigasi");
});

sidebar.querySelectorAll(".side-link").forEach((link) => {
  link.addEventListener("click", () => {
    sidebar.querySelectorAll(".side-link").forEach((item) => {
      item.classList.remove("active");
      item.removeAttribute("aria-current");
    });
    link.classList.add("active");
    link.setAttribute("aria-current", "location");
    closeMenu();
  });
});

document.addEventListener("pointerdown", (event) => {
  const isMobile = window.matchMedia("(max-width: 700px)").matches;
  if (isMobile && sidebar.classList.contains("open") && !sidebar.contains(event.target) && !menuButton.contains(event.target)) {
    closeMenu();
  }
});

document.addEventListener("keydown", (event) => {
  const target = event.target;
  const typing = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
  if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    searchInput.focus();
  }
  if (event.key === "Escape") {
    if (document.activeElement === searchInput && searchInput.value) {
      searchInput.value = "";
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    closeMenu();
  }
});

searchInput.addEventListener("input", () => {
  const query = searchInput.value.trim().toLocaleLowerCase("id");
  let visibleCount = 0;
  rows.forEach((row) => {
    const text = `${row.dataset.search} ${row.innerText}`.toLocaleLowerCase("id");
    const isVisible = text.includes(query);
    row.hidden = !isVisible;
    if (!isVisible) {
      const button = row.querySelector(".area-action");
      const detail = row.querySelector(".area-detail");
      row.classList.remove("expanded");
      button.setAttribute("aria-expanded", "false");
      detail.hidden = true;
    } else {
      visibleCount += 1;
    }
  });
  emptyMessage.hidden = visibleCount !== 0;
});

rows.forEach((row) => {
  const button = row.querySelector(".area-action");
  const detail = row.querySelector(".area-detail");
  button.addEventListener("click", () => {
    const isOpen = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!isOpen));
    detail.hidden = isOpen;
    row.classList.toggle("expanded", !isOpen);
  });
});

function setAuthMessage(message, kind = "") {
  authMessage.textContent = message;
  authMessage.dataset.kind = kind;
}

function openAuthDialog() {
  if (typeof authDialog.showModal === "function") authDialog.showModal();
  else authDialog.setAttribute("open", "");
}

accountButton.addEventListener("click", openAuthDialog);
authClose.addEventListener("click", () => authDialog.close());
authDialog.addEventListener("click", (event) => {
  if (event.target === authDialog) authDialog.close();
});
authDialog.addEventListener("close", () => accountButton.focus());

authModeSwitch.addEventListener("click", () => {
  authMode = authMode === "sign-in" ? "sign-up" : "sign-in";
  const signingUp = authMode === "sign-up";
  authTitle.textContent = signingUp ? "Buat akun." : "Masuk ke portal.";
  authIntro.textContent = signingUp
    ? "Gunakan email kerja untuk membuat akun Brembo Academy."
    : "Masuk untuk mendaftar kursus dan melihat informasi pelatihan internal.";
  authSubmit.innerHTML = signingUp ? 'Buat akun <span aria-hidden="true">→</span>' : 'Masuk <span aria-hidden="true">→</span>';
  authModeSwitch.textContent = signingUp ? "Masuk" : "Buat akun";
  authModeNote.firstChild.textContent = signingUp ? "Sudah punya akun? " : "Belum punya akun? ";
  authPassword.autocomplete = signingUp ? "new-password" : "current-password";
  setAuthMessage("Gunakan email dan kata sandi akun Anda.");
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabase) {
    setAuthMessage("Koneksi Supabase belum siap. Isi konfigurasi publik setelah project dibuat.", "error");
    return;
  }
  authSubmit.disabled = true;
  setAuthMessage(authMode === "sign-up" ? "Membuat akun…" : "Memeriksa akun…");
  try {
    const credentials = { email: authEmail.value.trim(), password: authPassword.value };
    const result = authMode === "sign-up"
      ? await supabase.auth.signUp(credentials)
      : await supabase.auth.signInWithPassword(credentials);
    if (result.error) throw result.error;
    if (authMode === "sign-up" && !result.data.session) {
      setAuthMessage("Akun dibuat. Periksa email untuk menyelesaikan verifikasi sebelum masuk.", "success");
    } else {
      setAuthMessage("Berhasil masuk.", "success");
      window.setTimeout(() => authDialog.close(), 500);
    }
  } catch (error) {
    const message = error.message?.includes("Email domain is not allowed")
      ? "Gunakan email kerja yang domainnya telah diizinkan oleh pengelola."
      : error.message || "Tidak dapat memproses akun. Coba lagi.";
    setAuthMessage(message, "error");
  } finally {
    authSubmit.disabled = false;
  }
});

authSignout.addEventListener("click", async () => {
  if (!supabase) return;
  authSignout.disabled = true;
  const { error } = await supabase.auth.signOut();
  authSignout.disabled = false;
  if (error) setAuthMessage(error.message, "error");
  else setAuthMessage("Anda sudah keluar.", "success");
});

function updateAuthUI(user) {
  currentUser = user;
  accountButton.textContent = user ? "Akun" : "Masuk";
  authForm.hidden = Boolean(user);
  authModeNote.hidden = Boolean(user);
  accountPanel.hidden = !user;
  if (user) {
    accountEmail.textContent = user.email || "Akun Brembo Academy";
    authTitle.textContent = "Akun Anda.";
    authIntro.textContent = "Status masuk aktif di Brembo Academy.";
    setAuthMessage("Akun terhubung.", "success");
  } else if (supabase) {
    authMode = "sign-in";
    authTitle.textContent = "Masuk ke portal.";
    authIntro.textContent = "Masuk untuk mendaftar kursus dan melihat informasi pelatihan internal.";
    authSubmit.innerHTML = 'Masuk <span aria-hidden="true">→</span>';
    authModeNote.firstChild.textContent = "Belum punya akun? ";
  }
  refreshCourseActions();
}

function updateCourseStatus(message, kind = "") {
  courseStatus.textContent = message;
  courseStatus.dataset.kind = kind;
  courseStatus.hidden = false;
}

function formatCourseDate(value) {
  if (!value) return "Tanggal diumumkan kemudian";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Tanggal diumumkan kemudian";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date);
}

function renderCourses(courses) {
  courseList.replaceChildren();
  courses.forEach((course) => {
    const card = document.createElement("article");
    card.className = "course-row";
    card.dataset.courseId = course.id;

    const copy = document.createElement("div");
    copy.className = "course-copy";
    const title = document.createElement("h3");
    title.textContent = course.title;
    const description = document.createElement("p");
    description.textContent = course.description || "Informasi kursus akan diperbarui oleh tim Academy.";
    const meta = document.createElement("p");
    meta.className = "course-meta";
    meta.textContent = [course.format, formatCourseDate(course.start_date)].filter(Boolean).join(" · ");
    copy.append(title, description, meta);

    const action = document.createElement("button");
    action.className = "primary-action course-action";
    action.type = "button";
    action.dataset.courseAction = "true";
    action.textContent = currentUser ? "Daftar" : "Masuk untuk daftar";
    action.addEventListener("click", () => registerForCourse(course.id, action));
    card.append(copy, action);
    courseList.append(card);
  });
  courseList.hidden = courses.length === 0;
  refreshCourseActions();
}

function refreshCourseActions() {
  document.querySelectorAll("[data-course-action]").forEach((button) => {
    button.textContent = currentUser ? "Daftar" : "Masuk untuk daftar";
  });
}

async function registerForCourse(courseId, button) {
  if (!currentUser) {
    openAuthDialog();
    return;
  }
  if (!supabase) return;
  button.disabled = true;
  button.textContent = "Memproses…";
  try {
    const { data, error } = await supabase.rpc("register_for_course", { p_course_id: courseId });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    if (result?.status === "already_registered") {
      updateCourseStatus("Anda sudah terdaftar pada kursus ini.", "success");
    } else if (result?.status === "registered") {
      updateCourseStatus("Pendaftaran berhasil dikirim.", "success");
    } else if (result?.status === "full") {
      updateCourseStatus("Kursus ini sudah mencapai kapasitas.", "error");
    } else if (result?.status === "unavailable") {
      updateCourseStatus("Kursus ini tidak tersedia untuk pendaftaran.", "error");
    } else {
      throw new Error("Sesi login tidak valid. Silakan masuk kembali.");
    }
  } catch (error) {
    updateCourseStatus(error.message || "Pendaftaran belum dapat diproses. Silakan coba lagi.", "error");
  } finally {
    button.disabled = false;
    button.textContent = "Daftar";
  }
}

async function initializeSupabase() {
  authSubmit.disabled = true;
  setAuthMessage("Menghubungkan ke Brembo Academy…");
  updateCourseStatus("Memeriksa koneksi portal…");
  try {
    const response = await fetch("/api/supabase/config", { cache: "no-store" });
    if (!response.ok) throw new Error("Konfigurasi Supabase belum dapat dimuat.");
    const config = await response.json();
    if (!config.ready || !config.url || !config.publishableKey) {
      setAuthMessage("Koneksi Supabase belum dikonfigurasi.", "error");
      updateCourseStatus("Portal belum terhubung ke project Supabase.", "error");
      return;
    }

    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    supabase = createClient(config.url, config.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    authSubmit.disabled = false;
    setAuthMessage("Masuk menggunakan akun Brembo Academy.");
    updateAuthUI(data.session?.user || null);
    if (data.session?.user) await loadCourses();
    else updateCourseStatus("Masuk untuk melihat kursus yang tersedia.");

    supabase.auth.onAuthStateChange((_event, session) => {
      updateAuthUI(session?.user || null);
      if (session?.user) {
        void loadCourses();
      } else {
        courseList.replaceChildren();
        courseList.hidden = true;
        updateCourseStatus("Masuk untuk melihat kursus yang tersedia.");
      }
    });
  } catch (error) {
    supabase = null;
    authSubmit.disabled = true;
    setAuthMessage("Koneksi belum berhasil. Periksa konfigurasi Supabase.", "error");
    updateCourseStatus(error.message || "Kursus belum dapat dimuat. Periksa konfigurasi Supabase.", "error");
  }
}

async function loadCourses() {
  if (!supabase) return;
  if (!currentUser) {
    courseList.replaceChildren();
    courseList.hidden = true;
    updateCourseStatus("Masuk untuk melihat kursus yang tersedia.");
    return;
  }
  updateCourseStatus("Memuat kursus…");
  const { data, error } = await supabase
    .from("courses")
    .select("id, title, description, format, start_date, is_published")
    .eq("is_published", true)
    .order("start_date", { ascending: true, nullsFirst: false });
  if (error) {
    courseList.hidden = true;
    updateCourseStatus("Katalog belum tersedia. Pastikan tabel courses dan kebijakan baca sudah dibuat di Supabase.", "error");
    return;
  }
  renderCourses(data || []);
  if (!data?.length) updateCourseStatus("Belum ada kursus yang dipublikasikan.");
  else courseStatus.hidden = true;
}

initializeSupabase();
