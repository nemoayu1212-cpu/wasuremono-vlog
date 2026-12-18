import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getDatabase,
  ref,
  push,
  set,
  update,
  remove,
  onValue,
  get,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";

const VETERAN_LIMIT = 10;

const statusNotice = document.getElementById("statusNotice");
function showNotice(msg) {
  statusNotice.textContent = msg;
  statusNotice.classList.remove("hidden");
}

const cfg = window.FIREBASE_CONFIG || {};
const firebaseReady = Boolean(cfg.apiKey && cfg.databaseURL && !String(cfg.apiKey).startsWith("YOUR_"));

let app = null;
let auth = null;
let db = null;
let provider = null;

if (firebaseReady) {
  app = initializeApp(cfg);
  auth = getAuth(app);
  db = getDatabase(app);
  provider = new GoogleAuthProvider();
} else {
  showNotice("config.js が未設定のため閲覧モード（オフライン表示）です。Firebase設定を入れるとログインと投稿が動きます。");
}

let currentUser = null;
let allPosts = {};
let allUsers = {};
let allFollows = {};
let allTrends = {};
let searchQuery = "";
let viewingProfileUid = null;
let activePostNumber = null;
let pendingImageDataUrl = "";

// Elements
const loginBtn = document.getElementById("loginBtn");
const logoutBtn = document.getElementById("logoutBtn");
const userControls = document.getElementById("userControls");
const headerAvatar = document.getElementById("headerAvatar");
const accountInfoBtn = document.getElementById("accountInfoBtn");
const openPostModalBtn = document.getElementById("openPostModalBtn");
const homeBtn = document.getElementById("homeBtn");

const detailSection = document.getElementById("detailSection");
const mainFeedWrap = document.getElementById("mainFeedWrap");
const detailCardWrap = document.getElementById("detailCardWrap");
const backToListBtn = document.getElementById("backToListBtn");
const copyUrlBtn = document.getElementById("copyUrlBtn");
const copyDataBtn = document.getElementById("copyDataBtn");

const searchInput = document.getElementById("searchInput");
const searchBtn = document.getElementById("searchBtn");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const trendingWordsList = document.getElementById("trendingWordsList");
const feedHeading = document.getElementById("feedHeading");
const postCount = document.getElementById("postCount");
const postsList = document.getElementById("postsList");

const postModal = document.getElementById("postModal");
const postModalTitle = document.getElementById("postModalTitle");
const postForm = document.getElementById("postForm");
const editPostId = document.getElementById("editPostId");
const postTitle = document.getElementById("postTitle");
const postBody = document.getElementById("postBody");
const publicData = document.getElementById("publicData");
const mediaType = document.getElementById("mediaType");
const mediaUrlWrap = document.getElementById("mediaUrlWrap");
const mediaUrl = document.getElementById("mediaUrl");
const imageFileWrap = document.getElementById("imageFileWrap");
const imageFileInput = document.getElementById("imageFileInput");

const profileModal = document.getElementById("profileModal");
const profileModalTitle = document.getElementById("profileModalTitle");
const profileAvatar = document.getElementById("profileAvatar");
const profileName = document.getElementById("profileName");
const profileBio = document.getElementById("profileBio");
const profilePostCount = document.getElementById("profilePostCount");
const profileFollowingCount = document.getElementById("profileFollowingCount");
const profileFollowersCount = document.getElementById("profileFollowersCount");
const profileActionWrap = document.getElementById("profileActionWrap");
const profileEditForm = document.getElementById("profileEditForm");
const editDisplayName = document.getElementById("editDisplayName");
const editBio = document.getElementById("editBio");
const profilePostsHeading = document.getElementById("profilePostsHeading");
const profilePostsList = document.getElementById("profilePostsList");

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeKey(word) {
  return encodeURIComponent(word.trim().toLowerCase()).replaceAll(".", "%2E");
}

function formatDate(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function extractHashtags(text) {
  const matches = String(text || "").match(/#[^\s#.,!?。、！？]+/g) || [];
  return [...new Set(matches.map((t) => t.slice(1).trim()).filter(Boolean))];
}

function parseHashNumber() {
  const m = String(location.hash || "").match(/^#(\d+)$/);
  return m ? Number(m[1]) : null;
}

function getPostByNumber(num) {
  return Object.values(allPosts).find((p) => Number(p.postNumber) === Number(num)) || null;
}

function getPostUrl(num) {
  return `${location.origin}${location.pathname}#${num}`;
}

function openModal(el) {
  el.classList.remove("hidden");
}
function closeModal(el) {
  el.classList.add("hidden");
}

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(document.getElementById(btn.dataset.close)));
});

// Auth buttons (always bound)
loginBtn.addEventListener("click", async () => {
  if (!firebaseReady) return showNotice("config.js に Firebase の設定を入力してください。");
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    showNotice("ログインに失敗しました: " + err.message);
  }
});

logoutBtn.addEventListener("click", async () => {
  if (!firebaseReady) return;
  await signOut(auth);
  closeModal(profileModal);
});

// Search buttons (always bound)
function runSearch() {
  searchQuery = searchInput.value.trim();
  clearSearchBtn.classList.toggle("hidden", !searchQuery);

  const numMatch = searchQuery.match(/^#?(\d+)$/);
  if (numMatch && getPostByNumber(Number(numMatch[1]))) {
    location.hash = `#${Number(numMatch[1])}`;
    return;
  }

  if (searchQuery && currentUser && firebaseReady) {
    recordTrendWord(searchQuery);
  }
  renderPosts();
}

searchBtn.addEventListener("click", runSearch);
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") runSearch();
});

clearSearchBtn.addEventListener("click", () => {
  searchQuery = "";
  searchInput.value = "";
  clearSearchBtn.classList.add("hidden");
  renderPosts();
});

homeBtn.addEventListener("click", () => {
  if (location.hash) {
    history.pushState("", document.title, location.pathname + location.search);
    syncRouteMode();
  }
  searchQuery = "";
  searchInput.value = "";
  clearSearchBtn.classList.add("hidden");
  renderPosts();
});

// Detail routing
function syncRouteMode() {
  activePostNumber = parseHashNumber();
  const isDetail = activePostNumber !== null;
  detailSection.classList.toggle("hidden", !isDetail);
  mainFeedWrap.classList.toggle("hidden", isDetail);
  if (isDetail) renderDetailPage();
}
window.addEventListener("hashchange", syncRouteMode);

backToListBtn.addEventListener("click", () => {
  history.pushState("", document.title, location.pathname + location.search);
  syncRouteMode();
});

copyUrlBtn.addEventListener("click", async () => {
  if (!activePostNumber) return;
  await navigator.clipboard.writeText(getPostUrl(activePostNumber));
  showNotice("URLをコピーしました。");
});

copyDataBtn.addEventListener("click", async () => {
  if (!activePostNumber) return;
  const post = getPostByNumber(activePostNumber);
  if (!post) return;
  await navigator.clipboard.writeText(JSON.stringify(post, null, 2));
  showNotice("公開データをコピーしました。");
});

function renderDetailPage() {
  if (activePostNumber === null) return;
  const post = getPostByNumber(activePostNumber);
  detailCardWrap.innerHTML = "";
  if (!post) {
    detailCardWrap.innerHTML = `<p class="muted">#${activePostNumber} のデータは見つかりません。</p>`;
    return;
  }
  document.title = `#${post.postNumber} ${post.title} - ブログ君`;
  detailCardWrap.appendChild(createEntryElement(post, true, true));
}

// Media inputs
mediaType.addEventListener("change", () => {
  const val = mediaType.value;
  mediaUrlWrap.classList.toggle("hidden", val === "none");
  imageFileWrap.classList.toggle("hidden", val !== "image");
  pendingImageDataUrl = "";
  imageFileInput.value = "";
});

imageFileInput.addEventListener("change", () => {
  const file = imageFileInput.files?.[0];
  if (!file) return;
  if (file.size > 350 * 1024) {
    showNotice("画像は350KB以下にしてください。");
    imageFileInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => { pendingImageDataUrl = String(reader.result || ""); };
  reader.readAsDataURL(file);
});

openPostModalBtn.addEventListener("click", () => {
  if (!currentUser) return showNotice("投稿するにはGoogleログインが必要です。");
  postModalTitle.textContent = "新規投稿";
  editPostId.value = "";
  postForm.reset();
  pendingImageDataUrl = "";
  mediaUrlWrap.classList.add("hidden");
  imageFileWrap.classList.add("hidden");
  openModal(postModal);
});

async function recordTrendWord(word) {
  if (!currentUser || !db || !word || word.length > 30) return;
  const wordRef = ref(db, `trends/${safeKey(word)}`);
  await runTransaction(wordRef, (cur) => {
    if (!cur) return { word: word.trim(), count: 1, updatedAt: Date.now() };
    return { ...cur, count: (cur.count || 0) + 1, updatedAt: Date.now() };
  }).catch(() => {});
}

postForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !db) return;

  const title = postTitle.value.trim();
  const body = postBody.value.trim();
  const dataText = publicData.value.trim();
  const type = mediaType.value;
  const finalMediaUrl =
    type === "image" && pendingImageDataUrl ? pendingImageDataUrl : type === "none" ? "" : mediaUrl.value.trim();

  const id = editPostId.value;
  if (id) {
    await update(ref(db, `posts/${id}`), {
      title, body, publicData: dataText, mediaType: type, mediaUrl: finalMediaUrl, updatedAt: Date.now()
    });
  } else {
    const tx = await runTransaction(ref(db, "counter/lastPostNumber"), (cur) => (cur || 0) + 1);
    const nextNumber = tx.snapshot.val();
    const newRef = push(ref(db, "posts"));
    await set(newRef, {
      id: newRef.key,
      postNumber: nextNumber,
      authorUid: currentUser.uid,
      title, body, publicData: dataText,
      mediaType: type, mediaUrl: finalMediaUrl,
      createdAt: Date.now(), updatedAt: Date.now(),
      likes: {}
    });
    location.hash = `#${nextNumber}`;
  }

  for (const tag of extractHashtags(body)) {
    await recordTrendWord(tag);
  }
  closeModal(postModal);
});

function renderMedia(post) {
  if (!post.mediaUrl || post.mediaType === "none") return "";
  const url = escapeHtml(post.mediaUrl);
  if (post.mediaType === "image") return `<div class="entry-media"><img src="${url}" alt="" loading="lazy" /></div>`;
  if (post.mediaType === "audio") return `<div class="entry-media"><audio src="${url}" controls preload="metadata"></audio></div>`;
  if (post.mediaType === "video") return `<div class="entry-media"><video src="${url}" controls preload="metadata"></video></div>`;
  return "";
}

function createEntryElement(post, showOwnerControls = false, isDetail = false) {
  const author = allUsers[post.authorUid] || {};
  const authorName = author.displayName || "ユーザー";
  const isOwner = currentUser && currentUser.uid === post.authorUid;
  const likesObj = post.likes || {};
  const likesCount = Object.keys(likesObj).length;
  const isLiked = currentUser && Boolean(likesObj[currentUser.uid]);
  const isVeteran = Number(post.postNumber) <= VETERAN_LIMIT;

  const el = document.createElement("article");
  el.className = "entry";
  el.innerHTML = `
    <div class="entry-meta">
      <div class="entry-meta-left">
        ${post.postNumber ? `<a class="num-link ${isVeteran ? "veteran" : ""}" href="#${post.postNumber}">#${post.postNumber}${isVeteran ? " 古参" : ""}</a>` : ""}
        <button type="button" class="author-link">
          <img src="${escapeHtml(author.photoURL || "")}" alt="" class="avatar-xs" />
          <span>${escapeHtml(authorName)}</span>
        </button>
      </div>
      <span class="muted">${formatDate(post.createdAt)}</span>
    </div>
    <h3 class="entry-title">${escapeHtml(post.title)}</h3>
    <p class="entry-body">${escapeHtml(post.body)}</p>
    ${post.publicData ? `<pre class="data-pre">${escapeHtml(post.publicData)}</pre>` : ""}
    ${renderMedia(post)}
    <div class="entry-foot">
      <div class="entry-actions">
        <button type="button" class="btn ${isLiked ? "btn-accent" : "btn-line"} like-btn">♥ ${likesCount}</button>
        ${!isDetail && post.postNumber ? `<a class="btn btn-line" href="#${post.postNumber}">専用ページ</a>` : ""}
      </div>
      ${isOwner && showOwnerControls ? `
        <div class="entry-actions">
          <button type="button" class="btn btn-line edit-btn">編集</button>
          <button type="button" class="btn btn-danger delete-btn">削除</button>
        </div>
      ` : ""}
    </div>
  `;

  el.querySelector(".author-link").addEventListener("click", () => openProfileModal(post.authorUid));
  el.querySelector(".like-btn").addEventListener("click", async () => {
    if (!currentUser || !db) return showNotice("いいねするにはGoogleログインが必要です。");
    const likeRef = ref(db, `posts/${post.id}/likes/${currentUser.uid}`);
    if (isLiked) await remove(likeRef);
    else await set(likeRef, true);
  });

  const editBtn = el.querySelector(".edit-btn");
  if (editBtn) {
    editBtn.addEventListener("click", () => {
      postModalTitle.textContent = `編集（#${post.postNumber || ""}）`;
      editPostId.value = post.id;
      postTitle.value = post.title || "";
      postBody.value = post.body || "";
      publicData.value = post.publicData || "";
      mediaType.value = post.mediaType || "none";
      mediaUrl.value = post.mediaUrl && !post.mediaUrl.startsWith("data:") ? post.mediaUrl : "";
      pendingImageDataUrl = post.mediaUrl && post.mediaUrl.startsWith("data:") ? post.mediaUrl : "";
      mediaUrlWrap.classList.toggle("hidden", mediaType.value === "none");
      imageFileWrap.classList.toggle("hidden", mediaType.value !== "image");
      closeModal(profileModal);
      openModal(postModal);
    });
  }

  const deleteBtn = el.querySelector(".delete-btn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", async () => {
      if (!db || !confirm("削除しますか？")) return;
      await remove(ref(db, `posts/${post.id}`));
      if (isDetail) {
        history.pushState("", document.title, location.pathname + location.search);
        syncRouteMode();
      }
    });
  }
  return el;
}

function renderPosts() {
  const q = searchQuery.toLowerCase();
  const list = Object.values(allPosts)
    .sort((a, b) => (b.postNumber || b.createdAt || 0) - (a.postNumber || a.createdAt || 0))
    .filter((p) => {
      if (!q) return true;
      const authorName = (allUsers[p.authorUid]?.displayName || "").toLowerCase();
      return (
        String(p.postNumber ? `#${p.postNumber}` : "").includes(q) ||
        (p.title || "").toLowerCase().includes(q) ||
        (p.body || "").toLowerCase().includes(q) ||
        (p.publicData || "").toLowerCase().includes(q) ||
        authorName.includes(q)
      );
    });

  feedHeading.textContent = q ? `「${searchQuery}」の検索結果` : "記事一覧";
  postCount.textContent = `${list.length}件`;
  postsList.innerHTML = "";
  if (!list.length) {
    postsList.innerHTML = `<p class="muted">該当する記事はありません。</p>`;
    return;
  }
  list.forEach((p) => postsList.appendChild(createEntryElement(p, false, false)));
}

function renderTrends() {
  const list = Object.values(allTrends).sort((a, b) => (b.count || 0) - (a.count || 0)).slice(0, 10);
  trendingWordsList.innerHTML = "";
  if (!list.length) {
    trendingWordsList.innerHTML = `<span class="muted">まだありません</span>`;
    return;
  }
  list.forEach((item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.textContent = `#${item.word} (${item.count})`;
    btn.addEventListener("click", () => {
      searchInput.value = item.word;
      searchQuery = item.word;
      clearSearchBtn.classList.remove("hidden");
      renderPosts();
    });
    trendingWordsList.appendChild(btn);
  });
}

function getFollowerCount(uid) {
  return Object.values(allFollows).filter((map) => map && map[uid]).length;
}
function getFollowingCount(uid) {
  return Object.keys(allFollows[uid] || {}).length;
}

accountInfoBtn.addEventListener("click", () => currentUser && openProfileModal(currentUser.uid));

function openProfileModal(uid) {
  viewingProfileUid = uid;
  renderProfileModal(uid);
  openModal(profileModal);
}

function renderProfileModal(uid) {
  const user = allUsers[uid] || { uid, displayName: "ユーザー", bio: "", photoURL: "" };
  const isMe = currentUser && currentUser.uid === uid;
  const userPosts = Object.values(allPosts)
    .filter((p) => p.authorUid === uid)
    .sort((a, b) => (b.postNumber || b.createdAt || 0) - (a.postNumber || a.createdAt || 0));

  profileModalTitle.textContent = isMe ? "Account Info" : `${user.displayName} さんのInfo`;
  profileAvatar.src = user.photoURL || "";
  profileName.textContent = user.displayName || "ユーザー";
  profileBio.textContent = user.bio || "自己紹介なし";
  profilePostCount.textContent = String(userPosts.length);
  profileFollowingCount.textContent = String(getFollowingCount(uid));
  profileFollowersCount.textContent = String(getFollowerCount(uid));

  profileActionWrap.innerHTML = "";
  if (isMe) {
    profileEditForm.classList.remove("hidden");
    editDisplayName.value = user.displayName || "";
    editBio.value = user.bio || "";
    profilePostsHeading.textContent = "自分の投稿一覧";
  } else {
    profileEditForm.classList.add("hidden");
    profilePostsHeading.textContent = "投稿一覧";
    const isFollowing = currentUser && Boolean(allFollows[currentUser.uid]?.[uid]);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn ${isFollowing ? "btn-line" : "btn-accent"}`;
    btn.textContent = isFollowing ? "フォロー解除" : "フォローする";
    btn.addEventListener("click", async () => {
      if (!currentUser || !db) return showNotice("フォローするにはGoogleログインが必要です。");
      const fRef = ref(db, `follows/${currentUser.uid}/${uid}`);
      if (isFollowing) await remove(fRef);
      else await set(fRef, true);
    });
    profileActionWrap.appendChild(btn);
  }

  profilePostsList.innerHTML = "";
  if (!userPosts.length) {
    profilePostsList.innerHTML = `<p class="muted">投稿はありません。</p>`;
  } else {
    userPosts.forEach((p) => profilePostsList.appendChild(createEntryElement(p, isMe, false)));
  }
}

profileEditForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !db) return;
  await update(ref(db, `users/${currentUser.uid}`), {
    displayName: editDisplayName.value.trim(),
    bio: editBio.value.trim(),
    updatedAt: Date.now()
  });
  showNotice("プロフィールを保存しました。");
});

if (firebaseReady) {
  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (user) {
      loginBtn.classList.add("hidden");
      userControls.classList.remove("hidden");
      headerAvatar.src = user.photoURL || "";
      const uRef = ref(db, `users/${user.uid}`);
      const snap = await get(uRef);
      if (!snap.exists()) {
        await set(uRef, { uid: user.uid, displayName: user.displayName || "ユーザー", photoURL: user.photoURL || "", bio: "", updatedAt: Date.now() });
      } else {
        await update(uRef, { photoURL: user.photoURL || snap.val().photoURL || "" });
      }
    } else {
      loginBtn.classList.remove("hidden");
      userControls.classList.add("hidden");
    }
    renderPosts();
    if (!profileModal.classList.contains("hidden") && viewingProfileUid) renderProfileModal(viewingProfileUid);
  });

  onValue(ref(db, "posts"), (snap) => {
    allPosts = snap.val() || {};
    renderPosts();
    renderDetailPage();
    if (!profileModal.classList.contains("hidden") && viewingProfileUid) renderProfileModal(viewingProfileUid);
  });
  onValue(ref(db, "users"), (snap) => { allUsers = snap.val() || {}; renderPosts(); renderDetailPage(); });
  onValue(ref(db, "follows"), (snap) => { allFollows = snap.val() || {}; });
  onValue(ref(db, "trends"), (snap) => { allTrends = snap.val() || {}; renderTrends(); });
}

renderPosts();
syncRouteMode();
