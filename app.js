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

const VETERAN_LIMIT = 10; // #1〜#10 を古参表示

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getDatabase(app);
const provider = new GoogleAuthProvider();

// State
let currentUser = null;
let allPosts = {};
let allUsers = {};
let allFollows = {};
let allTrends = {};
let activeTab = "posts";
let searchQuery = "";
let viewingProfileUid = null;
let activePostNumber = null; // #1, #2... の専用ページ表示用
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
const tabBtns = document.querySelectorAll(".tab-btn");

const postsSection = document.getElementById("postsSection");
const usersSection = document.getElementById("usersSection");
const postsList = document.getElementById("postsList");
const usersList = document.getElementById("usersList");
const postCount = document.getElementById("postCount");
const userCount = document.getElementById("userCount");
const feedHeading = document.getElementById("feedHeading");

const trendingWordsList = document.getElementById("trendingWordsList");
const rankingList = document.getElementById("rankingList");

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

// Utilities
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

function renderNumberBadge(num) {
  if (!num) return "";
  const isVeteran = Number(num) <= VETERAN_LIMIT;
  return `
    <a class="num-pill ${isVeteran ? "veteran" : ""}" href="#${num}" title="専用ページを開く">
      #${num}${isVeteran ? " 古参" : ""}
    </a>
  `;
}

function syncRouteMode() {
  activePostNumber = parseHashNumber();
  const isDetail = activePostNumber !== null;
  detailSection.classList.toggle("hidden", !isDetail);
  mainFeedWrap.classList.toggle("hidden", isDetail);
  if (isDetail) {
    renderDetailPage();
  }
}

window.addEventListener("hashchange", syncRouteMode);

async function recordTrendWord(word) {
  if (!currentUser || !word || word.length > 30) return;
  const key = safeKey(word);
  if (!key) return;
  const wordRef = ref(db, `trends/${key}`);
  await runTransaction(wordRef, (cur) => {
    if (!cur) return { word: word.trim(), count: 1, updatedAt: Date.now() };
    return { ...cur, count: (cur.count || 0) + 1, updatedAt: Date.now() };
  }).catch(() => {});
}

function openModal(el) {
  el.classList.remove("hidden");
}

function closeModal(el) {
  el.classList.add("hidden");
}

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => {
    closeModal(document.getElementById(btn.dataset.close));
  });
});

// Auth
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (user) {
    loginBtn.classList.add("hidden");
    userControls.classList.remove("hidden");
    headerAvatar.src = user.photoURL || "";

    const userRef = ref(db, `users/${user.uid}`);
    const snap = await get(userRef);
    if (!snap.exists()) {
      await set(userRef, {
        uid: user.uid,
        displayName: user.displayName || "名無しの雑談くん",
        photoURL: user.photoURL || "",
        bio: "",
        updatedAt: Date.now()
      });
    } else {
      await update(userRef, {
        photoURL: user.photoURL || snap.val().photoURL || ""
      });
    }
  } else {
    loginBtn.classList.remove("hidden");
    userControls.classList.add("hidden");
  }
  renderAll();
});

loginBtn.addEventListener("click", async () => {
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    alert("ログインに失敗しました: " + err.message);
  }
});

logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
  closeModal(profileModal);
});

// Realtime DB Listeners
onValue(ref(db, "posts"), (snap) => {
  allPosts = snap.val() || {};
  renderPosts();
  renderRanking();
  renderDetailPage();
  if (!profileModal.classList.contains("hidden") && viewingProfileUid) {
    renderProfileModal(viewingProfileUid);
  }
});

onValue(ref(db, "users"), (snap) => {
  allUsers = snap.val() || {};
  renderUsers();
  renderPosts();
  renderDetailPage();
  if (!profileModal.classList.contains("hidden") && viewingProfileUid) {
    renderProfileModal(viewingProfileUid);
  }
});

onValue(ref(db, "follows"), (snap) => {
  allFollows = snap.val() || {};
  renderUsers();
  if (!profileModal.classList.contains("hidden") && viewingProfileUid) {
    renderProfileModal(viewingProfileUid);
  }
});

onValue(ref(db, "trends"), (snap) => {
  allTrends = snap.val() || {};
  renderTrends();
});

// Detail page actions
backToListBtn.addEventListener("click", () => {
  history.pushState("", document.title, location.pathname + location.search);
  syncRouteMode();
});

copyUrlBtn.addEventListener("click", async () => {
  if (!activePostNumber) return;
  await navigator.clipboard.writeText(getPostUrl(activePostNumber));
  alert("専用ページのURLをコピーしました！");
});

copyDataBtn.addEventListener("click", async () => {
  if (!activePostNumber) return;
  const post = getPostByNumber(activePostNumber);
  if (!post) return;
  const payload = JSON.stringify(
    {
      number: post.postNumber,
      veteran: Number(post.postNumber) <= VETERAN_LIMIT,
      url: getPostUrl(post.postNumber),
      title: post.title,
      body: post.body,
      publicData: post.publicData || "",
      mediaType: post.mediaType || "none",
      mediaUrl: post.mediaUrl || "",
      createdAt: post.createdAt
    },
    null,
    2
  );
  await navigator.clipboard.writeText(payload);
  alert("公開データをコピーしました！");
});

function renderDetailPage() {
  if (activePostNumber === null) return;
  const post = getPostByNumber(activePostNumber);
  detailCardWrap.innerHTML = "";

  if (!Object.keys(allPosts).length) {
    detailCardWrap.innerHTML = `<div class="card"><p class="muted">読み込み中...</p></div>`;
    return;
  }
  if (!post) {
    detailCardWrap.innerHTML = `<div class="card"><p class="muted">#${activePostNumber} のデータは見つかりませんでした。</p></div>`;
    return;
  }
  document.title = `#${post.postNumber} ${post.title} - 雑談くん!`;
  detailCardWrap.appendChild(createPostCardElement(post, true, true));
}

// Search & Tabs
homeBtn.addEventListener("click", () => {
  if (location.hash) {
    history.pushState("", document.title, location.pathname + location.search);
    syncRouteMode();
  }
  searchQuery = "";
  searchInput.value = "";
  clearSearchBtn.classList.add("hidden");
  switchTab("posts");
});

function switchTab(tab) {
  activeTab = tab;
  tabBtns.forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  postsSection.classList.toggle("hidden", tab !== "posts");
  usersSection.classList.toggle("hidden", tab !== "users");
}

tabBtns.forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

function runSearch() {
  searchQuery = searchInput.value.trim();
  clearSearchBtn.classList.toggle("hidden", !searchQuery);

  // #1 のように番号検索されたら専用ページへ移動
  const numMatch = searchQuery.match(/^#?(\d+)$/);
  if (numMatch && getPostByNumber(Number(numMatch[1]))) {
    location.hash = `#${Number(numMatch[1])}`;
    return;
  }

  if (searchQuery && currentUser) {
    recordTrendWord(searchQuery);
  }
  renderPosts();
  renderUsers();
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
  renderUsers();
});

// Media input toggle
mediaType.addEventListener("change", () => {
  const val = mediaType.value;
  mediaUrlWrap.classList.toggle("hidden", val === "none");
  imageFileWrap.classList.toggle("hidden", val !== "image");
  pendingImageDataUrl = "";
  imageFileInput.value = "";
});

imageFileInput.addEventListener("change", () => {
  const file = imageFileInput.files?.[0];
  if (!file) {
    pendingImageDataUrl = "";
    return;
  }
  if (file.size > 350 * 1024) {
    alert("画像サイズが大きすぎます（350KB以下にしてください）。URL貼り付けも使えます。");
    imageFileInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    pendingImageDataUrl = String(reader.result || "");
  };
  reader.readAsDataURL(file);
});

// Open Post Modal
openPostModalBtn.addEventListener("click", () => {
  if (!currentUser) return alert("投稿するにはGoogleログインが必要です。");
  postModalTitle.textContent = "新規投稿";
  editPostId.value = "";
  postForm.reset();
  pendingImageDataUrl = "";
  mediaUrlWrap.classList.add("hidden");
  imageFileWrap.classList.add("hidden");
  openModal(postModal);
});

// Submit Post (Create / Edit)
postForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return alert("Googleログインが必要です。");

  const title = postTitle.value.trim();
  const body = postBody.value.trim();
  const dataText = publicData.value.trim();
  const type = mediaType.value;
  const finalMediaUrl =
    type === "image" && pendingImageDataUrl
      ? pendingImageDataUrl
      : type === "none"
      ? ""
      : mediaUrl.value.trim();

  const id = editPostId.value;
  if (id) {
    await update(ref(db, `posts/${id}`), {
      title,
      body,
      publicData: dataText,
      mediaType: type,
      mediaUrl: finalMediaUrl,
      updatedAt: Date.now()
    });
  } else {
    // 連番採番（#1, #2, #3...）
    const counterRef = ref(db, "counter/lastPostNumber");
    const tx = await runTransaction(counterRef, (cur) => (cur || 0) + 1);
    const nextNumber = tx.snapshot.val();

    const newRef = push(ref(db, "posts"));
    await set(newRef, {
      id: newRef.key,
      postNumber: nextNumber,
      authorUid: currentUser.uid,
      title,
      body,
      publicData: dataText,
      mediaType: type,
      mediaUrl: finalMediaUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      likes: {}
    });

    location.hash = `#${nextNumber}`;
  }

  for (const tag of extractHashtags(body)) {
    await recordTrendWord(tag);
  }

  closeModal(postModal);
});

// Render helpers
function renderMedia(post) {
  if (!post.mediaUrl || post.mediaType === "none") return "";
  const url = escapeHtml(post.mediaUrl);
  if (post.mediaType === "image") {
    return `<div class="post-media"><img src="${url}" alt="投稿画像" loading="lazy" /></div>`;
  }
  if (post.mediaType === "audio") {
    return `<div class="post-media"><audio src="${url}" controls preload="metadata"></audio></div>`;
  }
  if (post.mediaType === "video") {
    return `<div class="post-media"><video src="${url}" controls preload="metadata"></video></div>`;
  }
  return "";
}

function createPostCardElement(post, showOwnerControls = false, isDetail = false) {
  const author = allUsers[post.authorUid] || {};
  const authorName = author.displayName || "ユーザー";
  const avatar = author.photoURL || "";
  const isOwner = currentUser && currentUser.uid === post.authorUid;
  const likesObj = post.likes || {};
  const likesCount = Object.keys(likesObj).length;
  const isLiked = currentUser && Boolean(likesObj[currentUser.uid]);

  const card = document.createElement("article");
  card.className = "post-card";
  card.innerHTML = `
    <div class="post-meta">
      <div class="post-meta-left">
        ${renderNumberBadge(post.postNumber)}
        <button class="author-btn" data-user="${escapeHtml(post.authorUid)}">
          <img src="${escapeHtml(avatar)}" alt="" class="avatar-xs" />
          <span>${escapeHtml(authorName)}</span>
        </button>
      </div>
      <span class="muted">${formatDate(post.createdAt)}</span>
    </div>
    <h3 class="post-title">${escapeHtml(post.title)}</h3>
    <p class="post-body">${escapeHtml(post.body)}</p>
    ${
      post.publicData
        ? `<div class="public-data-box"><span class="public-data-label">公開データ</span><pre>${escapeHtml(post.publicData)}</pre></div>`
        : ""
    }
    ${renderMedia(post)}
    <div class="post-footer">
      <div class="post-actions">
        <button class="btn ${isLiked ? "btn-primary" : "btn-secondary"} like-btn" data-id="${escapeHtml(post.id)}">
          ♥ いいね ${likesCount}
        </button>
        ${
          !isDetail && post.postNumber
            ? `<a class="btn btn-ghost" href="#${post.postNumber}">専用ページを開く</a>`
            : ""
        }
      </div>
      ${
        isOwner && showOwnerControls
          ? `
        <div class="post-actions">
          <button class="btn btn-secondary edit-btn" data-id="${escapeHtml(post.id)}">編集</button>
          <button class="btn btn-danger delete-btn" data-id="${escapeHtml(post.id)}">削除</button>
        </div>
      `
          : ""
      }
    </div>
  `;

  card.querySelector(".author-btn").addEventListener("click", () => {
    openProfileModal(post.authorUid);
  });

  card.querySelector(".like-btn").addEventListener("click", async () => {
    if (!currentUser) return alert("いいねするにはGoogleログインが必要です。");
    const likeRef = ref(db, `posts/${post.id}/likes/${currentUser.uid}`);
    if (isLiked) await remove(likeRef);
    else await set(likeRef, true);
  });

  const editBtn = card.querySelector(".edit-btn");
  if (editBtn) {
    editBtn.addEventListener("click", () => {
      postModalTitle.textContent = `投稿を編集（#${post.postNumber || ""}）`;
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

  const deleteBtn = card.querySelector(".delete-btn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", async () => {
      if (!confirm("この投稿を削除しますか？")) return;
      await remove(ref(db, `posts/${post.id}`));
      if (isDetail) {
        history.pushState("", document.title, location.pathname + location.search);
        syncRouteMode();
      }
    });
  }

  return card;
}

function renderPosts() {
  const q = searchQuery.toLowerCase();
  const list = Object.values(allPosts)
    .sort((a, b) => (b.postNumber || b.createdAt || 0) - (a.postNumber || a.createdAt || 0))
    .filter((p) => {
      if (!q) return true;
      const authorName = (allUsers[p.authorUid]?.displayName || "").toLowerCase();
      const numStr = p.postNumber ? `#${p.postNumber}` : "";
      return (
        numStr.includes(q) ||
        (p.title || "").toLowerCase().includes(q) ||
        (p.body || "").toLowerCase().includes(q) ||
        (p.publicData || "").toLowerCase().includes(q) ||
        authorName.includes(q)
      );
    });

  feedHeading.textContent = q ? `「${searchQuery}」の検索結果` : "最新の雑談";
  postCount.textContent = `${list.length}件`;
  postsList.innerHTML = "";

  if (!list.length) {
    postsList.innerHTML = `<p class="muted">該当する投稿はありません。</p>`;
    return;
  }

  list.forEach((post) => postsList.appendChild(createPostCardElement(post, false, false)));
}

function getFollowerCount(uid) {
  return Object.values(allFollows).filter((map) => map && map[uid]).length;
}

function getFollowingCount(uid) {
  return Object.keys(allFollows[uid] || {}).length;
}

function renderUsers() {
  const q = searchQuery.toLowerCase();
  const list = Object.values(allUsers).filter((u) => {
    if (!q) return true;
    return (
      (u.displayName || "").toLowerCase().includes(q) ||
      (u.bio || "").toLowerCase().includes(q)
    );
  });

  userCount.textContent = `${list.length}人`;
  usersList.innerHTML = "";

  if (!list.length) {
    usersList.innerHTML = `<p class="muted">該当するユーザーはいません。</p>`;
    return;
  }

  list.forEach((u) => {
    const isMe = currentUser && currentUser.uid === u.uid;
    const isFollowing = currentUser && Boolean(allFollows[currentUser.uid]?.[u.uid]);

    const card = document.createElement("div");
    card.className = "user-card";
    card.innerHTML = `
      <div class="user-card-left">
        <img src="${escapeHtml(u.photoURL || "")}" alt="" class="avatar-sm" />
        <div>
          <h3>${escapeHtml(u.displayName || "ユーザー")}</h3>
          <p>${escapeHtml(u.bio || "自己紹介なし")} ・ フォロワー ${getFollowerCount(u.uid)}</p>
        </div>
      </div>
      <div>
        ${
          isMe
            ? `<button class="btn btn-secondary info-btn">Account Info</button>`
            : `
          <button class="btn ${isFollowing ? "btn-secondary" : "btn-primary"} follow-btn">
            ${isFollowing ? "フォロー中" : "フォロー"}
          </button>
        `
        }
      </div>
    `;

    card.querySelector(".user-card-left").addEventListener("click", () => openProfileModal(u.uid));

    const infoBtn = card.querySelector(".info-btn");
    if (infoBtn) infoBtn.addEventListener("click", () => openProfileModal(u.uid));

    const followBtn = card.querySelector(".follow-btn");
    if (followBtn) {
      followBtn.addEventListener("click", async () => {
        if (!currentUser) return alert("フォローするにはGoogleログインが必要です。");
        const fRef = ref(db, `follows/${currentUser.uid}/${u.uid}`);
        if (isFollowing) await remove(fRef);
        else await set(fRef, true);
      });
    }

    usersList.appendChild(card);
  });
}

function renderTrends() {
  const list = Object.values(allTrends)
    .sort((a, b) => (b.count || 0) - (a.count || 0))
    .slice(0, 12);

  trendingWordsList.innerHTML = "";
  if (!list.length) {
    trendingWordsList.innerHTML = `<span class="muted">まだデータがありません</span>`;
    return;
  }

  list.forEach((item) => {
    const btn = document.createElement("button");
    btn.className = "tag-chip";
    btn.textContent = `#${item.word} (${item.count})`;
    btn.addEventListener("click", () => {
      searchInput.value = item.word;
      searchQuery = item.word;
      clearSearchBtn.classList.remove("hidden");
      switchTab("posts");
      renderPosts();
    });
    trendingWordsList.appendChild(btn);
  });
}

function renderRanking() {
  const list = Object.values(allPosts)
    .map((p) => ({
      ...p,
      likesCount: Object.keys(p.likes || {}).length
    }))
    .sort((a, b) => b.likesCount - a.likesCount || (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 5);

  rankingList.innerHTML = "";
  if (!list.length) {
    rankingList.innerHTML = `<li class="muted">まだデータがありません</li>`;
    return;
  }

  list.forEach((p) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <div class="ranking-item-title">#${p.postNumber || "-"} ${escapeHtml(p.title)}</div>
      <div class="ranking-item-meta">♥ ${p.likesCount} ・ ${escapeHtml(allUsers[p.authorUid]?.displayName || "ユーザー")}</div>
    `;
    li.querySelector(".ranking-item-title").addEventListener("click", () => {
      if (p.postNumber) location.hash = `#${p.postNumber}`;
    });
    rankingList.appendChild(li);
  });
}

// Profile / Account Info
accountInfoBtn.addEventListener("click", () => {
  if (!currentUser) return;
  openProfileModal(currentUser.uid);
});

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

  profileModalTitle.textContent = isMe ? "Account Info（マイページ）" : `${user.displayName} さんのInfo`;
  profileAvatar.src = user.photoURL || "";
  profileName.textContent = user.displayName || "ユーザー";
  profileBio.textContent = user.bio || "自己紹介はまだありません。";
  profilePostCount.textContent = String(userPosts.length);
  profileFollowingCount.textContent = String(getFollowingCount(uid));
  profileFollowersCount.textContent = String(getFollowerCount(uid));

  profileActionWrap.innerHTML = "";
  if (isMe) {
    profileEditForm.classList.remove("hidden");
    editDisplayName.value = user.displayName || "";
    editBio.value = user.bio || "";
    profilePostsHeading.textContent = "自分の投稿一覧（編集・削除）";
  } else {
    profileEditForm.classList.add("hidden");
    profilePostsHeading.textContent = "投稿一覧";
    const isFollowing = currentUser && Boolean(allFollows[currentUser.uid]?.[uid]);
    const followBtn = document.createElement("button");
    followBtn.className = `btn ${isFollowing ? "btn-secondary" : "btn-primary"}`;
    followBtn.textContent = isFollowing ? "フォロー中（解除する）" : "フォローする";
    followBtn.addEventListener("click", async () => {
      if (!currentUser) return alert("フォローするにはGoogleログインが必要です。");
      const fRef = ref(db, `follows/${currentUser.uid}/${uid}`);
      if (isFollowing) await remove(fRef);
      else await set(fRef, true);
    });
    profileActionWrap.appendChild(followBtn);
  }

  profilePostsList.innerHTML = "";
  if (!userPosts.length) {
    profilePostsList.innerHTML = `<p class="muted">まだ投稿はありません。</p>`;
  } else {
    userPosts.forEach((post) => {
      profilePostsList.appendChild(createPostCardElement(post, isMe, false));
    });
  }
}

profileEditForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  await update(ref(db, `users/${currentUser.uid}`), {
    displayName: editDisplayName.value.trim(),
    bio: editBio.value.trim(),
    updatedAt: Date.now()
  });
  alert("プロフィールを保存しました！");
});

function renderAll() {
  renderPosts();
  renderUsers();
  renderTrends();
  renderRanking();
  syncRouteMode();
}
