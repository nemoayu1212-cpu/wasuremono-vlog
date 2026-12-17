firebase.initializeApp(window.FIREBASE_CONFIG);
const auth = firebase.auth();
const db = firebase.database();

const els = {
  loginBtn: document.getElementById("loginBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  accountInfoBtn: document.getElementById("accountInfoBtn"),
  openPostModalBtn: document.getElementById("openPostModalBtn"),
  goHomeBtn: document.getElementById("goHomeBtn"),
  searchInput: document.getElementById("searchInput"),
  searchBtn: document.getElementById("searchBtn"),
  tabBtns: document.querySelectorAll(".tab-btn"),
  trendingWordsList: document.getElementById("trendingWordsList"),
  postsView: document.getElementById("postsView"),
  usersView: document.getElementById("usersView"),
  rankingView: document.getElementById("rankingView"),
  postsList: document.getElementById("postsList"),
  usersList: document.getElementById("usersList"),
  rankingList: document.getElementById("rankingList"),
  postModal: document.getElementById("postModal"),
  postModalTitle: document.getElementById("postModalTitle"),
  postForm: document.getElementById("postForm"),
  editPostId: document.getElementById("editPostId"),
  postTitle: document.getElementById("postTitle"),
  postBody: document.getElementById("postBody"),
  mediaType: document.getElementById("mediaType"),
  mediaUrlWrap: document.getElementById("mediaUrlWrap"),
  mediaUrl: document.getElementById("mediaUrl"),
  imageFileWrap: document.getElementById("imageFileWrap"),
  imageFileInput: document.getElementById("imageFileInput"),
  imageFileStatus: document.getElementById("imageFileStatus"),
  profileModal: document.getElementById("profileModal"),
  profileModalHeading: document.getElementById("profileModalHeading"),
  profileHeader: document.getElementById("profileHeader"),
  profileEditArea: document.getElementById("profileEditArea"),
  profileDisplayName: document.getElementById("profileDisplayName"),
  profileBio: document.getElementById("profileBio"),
  saveProfileBtn: document.getElementById("saveProfileBtn"),
  profilePostsHeading: document.getElementById("profilePostsHeading"),
  profilePostsList: document.getElementById("profilePostsList")
};

let currentUser = null;
let allPosts = {};
let allUsers = {};
let allFollows = {};
let currentTab = "posts";
let uploadedImageDataUrl = "";

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getYouTubeEmbed(url) {
  const m = String(url || "").match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/);
  return m ? `https://www.youtube.com/embed/${m[1]}` : null;
}

function renderMedia(post) {
  if (!post.mediaType || post.mediaType === "none" || !post.mediaUrl) return "";
  const safeUrl = escapeHtml(post.mediaUrl);
  if (post.mediaType === "image") {
    return `<div class="post-media"><img src="${safeUrl}" alt="投稿画像" loading="lazy" /></div>`;
  }
  if (post.mediaType === "audio") {
    return `<div class="post-media"><audio controls src="${safeUrl}"></audio></div>`;
  }
  if (post.mediaType === "video") {
    const yt = getYouTubeEmbed(post.mediaUrl);
    if (yt) {
      return `<div class="post-media"><iframe width="100%" height="315" src="${yt}" frameborder="0" allowfullscreen></iframe></div>`;
    }
    return `<div class="post-media"><video controls src="${safeUrl}"></video></div>`;
  }
  return "";
}

function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.dataset.close));
});

// 認証状態の監視
auth.onAuthStateChanged(async (user) => {
  currentUser = user;
  if (user) {
    els.loginBtn.classList.add("hidden");
    els.accountInfoBtn.classList.remove("hidden");
    els.openPostModalBtn.classList.remove("hidden");

    const userRef = db.ref(`users/${user.uid}`);
    const snap = await userRef.get();
    if (!snap.exists()) {
      await userRef.set({
        uid: user.uid,
        displayName: user.displayName || "名無しさん",
        photoURL: user.photoURL || "",
        bio: "",
        createdAt: Date.now()
      });
    }
  } else {
    els.loginBtn.classList.remove("hidden");
    els.accountInfoBtn.classList.add("hidden");
    els.openPostModalBtn.classList.add("hidden");
  }
  renderAll();
});

els.loginBtn.addEventListener("click", async () => {
  const provider = new firebase.auth.GoogleAuthProvider();
  try {
    await auth.signInWithPopup(provider);
  } catch (err) {
    alert("ログインに失敗しました: " + err.message);
  }
});

els.logoutBtn.addEventListener("click", async () => {
  await auth.signOut();
  closeModal("profileModal");
});

// データ購読
db.ref("posts").on("value", (snap) => {
  allPosts = snap.val() || {};
  renderAll();
});

db.ref("users").on("value", (snap) => {
  allUsers = snap.val() || {};
  renderAll();
});

db.ref("follows").on("value", (snap) => {
  allFollows = snap.val() || {};
  renderUsers();
});

db.ref("trends").on("value", (snap) => {
  const data = snap.val() || {};
  const sorted = Object.entries(data)
    .sort((a, b) => (b[1].count || 0) - (a[1].count || 0))
    .slice(0, 12);

  if (sorted.length === 0) {
    els.trendingWordsList.innerHTML = `<span class="muted">まだトレンドワードはありません</span>`;
    return;
  }
  els.trendingWordsList.innerHTML = sorted
    .map(([word, info]) => `<button class="chip" data-word="${escapeHtml(word)}">${escapeHtml(word)} (${info.count})</button>`)
    .join("");

  els.trendingWordsList.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      els.searchInput.value = chip.dataset.word;
      switchTab("posts");
      renderAll();
    });
  });
});

// タブ切り替え
function switchTab(tab) {
  currentTab = tab;
  els.tabBtns.forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  els.postsView.classList.toggle("hidden", tab !== "posts");
  els.usersView.classList.toggle("hidden", tab !== "users");
  els.rankingView.classList.toggle("hidden", tab !== "ranking");
}

els.tabBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    switchTab(btn.dataset.tab);
    renderAll();
  });
});

els.goHomeBtn.addEventListener("click", () => {
  els.searchInput.value = "";
  switchTab("posts");
  renderAll();
});

// 検索・トレンド記録
function sanitizeTrendKey(word) {
  return word.trim().toLowerCase().replace(/[.#$[\]/]/g, "").slice(0, 24);
}

async function recordTrendWord(rawWord) {
  if (!currentUser) return; // セキュリティルール上、ログイン済みのみ記録
  const key = sanitizeTrendKey(rawWord);
  if (!key) return;
  const ref = db.ref(`trends/${key}/count`);
  await ref.transaction((val) => (val || 0) + 1);
}

els.searchBtn.addEventListener("click", () => {
  const q = els.searchInput.value.trim();
  if (q && q.length >= 2) {
    recordTrendWord(q);
  }
  renderAll();
});

els.searchInput.addEventListener("input", () => renderAll());

// 投稿モーダル制御
els.openPostModalBtn.addEventListener("click", () => {
  els.postModalTitle.textContent = "新規投稿";
  els.postForm.reset();
  els.editPostId.value = "";
  uploadedImageDataUrl = "";
  els.imageFileStatus.textContent = "";
  toggleMediaInputs();
  openModal("postModal");
});

function toggleMediaInputs() {
  const t = els.mediaType.value;
  els.mediaUrlWrap.classList.toggle("hidden", t === "none");
  els.imageFileWrap.classList.toggle("hidden", t !== "image");
}

els.mediaType.addEventListener("change", toggleMediaInputs);

els.imageFileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 300 * 1024) {
    els.imageFileStatus.textContent = "300KB以下の画像を選んでください（それ以上はURLで指定してね）";
    els.imageFileInput.value = "";
    uploadedImageDataUrl = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    uploadedImageDataUrl = reader.result;
    els.imageFileStatus.textContent = "画像を読み込みました！";
  };
  reader.readAsDataURL(file);
});

els.postForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) {
    alert("投稿するにはGoogleログインが必要です。");
    return;
  }
  const title = els.postTitle.value.trim();
  const body = els.postBody.value.trim();
  const mediaType = els.mediaType.value;
  let mediaUrl = els.mediaUrl.value.trim();
  if (mediaType === "image" && uploadedImageDataUrl) {
    mediaUrl = uploadedImageDataUrl;
  }

  const editId = els.editPostId.value;
  const profile = allUsers[currentUser.uid] || {};

  if (editId) {
    await db.ref(`posts/${editId}`).update({
      title,
      body,
      mediaType,
      mediaUrl,
      updatedAt: Date.now()
    });
  } else {
    const newRef = db.ref("posts").push();
    await newRef.set({
      id: newRef.key,
      uid: currentUser.uid,
      authorName: profile.displayName || currentUser.displayName || "名無しさん",
      authorPhoto: profile.photoURL || currentUser.photoURL || "",
      title,
      body,
      mediaType,
      mediaUrl,
      likes: 0,
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
  }

  // ハッシュタグをトレンドワードとして記録
  const tags = body.match(/#([^\s#]+)/g) || [];
  for (const tag of tags.slice(0, 5)) {
    await recordTrendWord(tag.replace(/^#/, ""));
  }

  closeModal("postModal");
});

// いいね
async function likePost(postId) {
  if (!currentUser) {
    alert("いいねするにはGoogleログインが必要です。");
    return;
  }
  const ref = db.ref(`posts/${postId}/likes`);
  await ref.transaction((val) => (val || 0) + 1);
}

// フォロー
async function toggleFollow(targetUid) {
  if (!currentUser) {
    alert("フォローするにはGoogleログインが必要です。");
    return;
  }
  const myFollowRef = db.ref(`follows/${currentUser.uid}/${targetUid}`);
  const snap = await myFollowRef.get();
  if (snap.exists()) {
    await myFollowRef.remove();
  } else {
    await myFollowRef.set(true);
  }
}

function countFollowers(uid) {
  let c = 0;
  for (const fromUid of Object.keys(allFollows)) {
    if (allFollows[fromUid] && allFollows[fromUid][uid]) c++;
  }
  return c;
}

function countFollowing(uid) {
  return allFollows[uid] ? Object.keys(allFollows[uid]).length : 0;
}

// 投稿カードHTML生成
function createPostCardHtml(post) {
  const isOwner = currentUser && currentUser.uid === post.uid;
  const dateStr = new Date(post.createdAt || Date.now()).toLocaleString("ja-JP");
  return `
    <article class="post-card">
      <div class="post-meta" data-open-user="${escapeHtml(post.uid)}">
        <img class="avatar" src="${escapeHtml(post.authorPhoto || "")}" alt="" onerror="this.style.visibility='hidden'" />
        <div>
          <strong>${escapeHtml(post.authorName || "名無しさん")}</strong>
          <div class="muted small">${dateStr}</div>
        </div>
      </div>
      <h3 class="post-title">${escapeHtml(post.title)}</h3>
      <p class="post-body">${escapeHtml(post.body)}</p>
      ${renderMedia(post)}
      <div class="post-footer">
        <button class="btn btn-outline btn-sm" data-like="${escapeHtml(post.id)}">
          👍 いいね (${post.likes || 0})
        </button>
        ${isOwner ? `
          <div>
            <button class="btn btn-outline btn-sm" data-edit="${escapeHtml(post.id)}">編集</button>
            <button class="btn btn-danger btn-sm" data-delete="${escapeHtml(post.id)}">削除</button>
          </div>
        ` : ""}
      </div>
    </article>
  `;
}

function bindPostCardEvents(container) {
  container.querySelectorAll("[data-like]").forEach((btn) => {
    btn.addEventListener("click", () => likePost(btn.dataset.like));
  });
  container.querySelectorAll("[data-open-user]").forEach((el) => {
    el.addEventListener("click", () => openProfileModal(el.dataset.openUser));
  });
  container.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = allPosts[btn.dataset.edit];
      if (!p) return;
      els.postModalTitle.textContent = "投稿を編集";
      els.editPostId.value = p.id;
      els.postTitle.value = p.title || "";
      els.postBody.value = p.body || "";
      els.mediaType.value = p.mediaType || "none";
      els.mediaUrl.value = p.mediaUrl && !p.mediaUrl.startsWith("data:") ? p.mediaUrl : "";
      uploadedImageDataUrl = p.mediaUrl && p.mediaUrl.startsWith("data:") ? p.mediaUrl : "";
      els.imageFileStatus.textContent = uploadedImageDataUrl ? "現在の画像を保持中" : "";
      toggleMediaInputs();
      closeModal("profileModal");
      openModal("postModal");
    });
  });
  container.querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("この投稿を削除しますか？")) return;
      await db.ref(`posts/${btn.dataset.delete}`).remove();
    });
  });
}

function renderPosts() {
  const q = els.searchInput.value.trim().toLowerCase();
  const list = Object.values(allPosts)
    .filter((p) => {
      if (!q) return true;
      return (
        (p.title || "").toLowerCase().includes(q) ||
        (p.body || "").toLowerCase().includes(q) ||
        (p.authorName || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (list.length === 0) {
    els.postsList.innerHTML = `<p class="muted">該当する投稿がありません。</p>`;
    return;
  }
  els.postsList.innerHTML = list.map(createPostCardHtml).join("");
  bindPostCardEvents(els.postsList);
}

function renderRanking() {
  const list = Object.values(allPosts)
    .sort((a, b) => (b.likes || 0) - (a.likes || 0))
    .slice(0, 10);

  if (list.length === 0) {
    els.rankingList.innerHTML = `<p class="muted">まだランキングデータがありません。</p>`;
    return;
  }
  els.rankingList.innerHTML = list.map(createPostCardHtml).join("");
  bindPostCardEvents(els.rankingList);
}

function renderUsers() {
  const q = els.searchInput.value.trim().toLowerCase();
  const list = Object.values(allUsers).filter((u) => {
    if (!q) return true;
    return (
      (u.displayName || "").toLowerCase().includes(q) ||
      (u.bio || "").toLowerCase().includes(q)
    );
  });

  if (list.length === 0) {
    els.usersList.innerHTML = `<p class="muted">ユーザーが見つかりませんでした。</p>`;
    return;
  }
  els.usersList.innerHTML = list
    .map((u) => {
      const isMe = currentUser && currentUser.uid === u.uid;
      const isFollowing = currentUser && allFollows[currentUser.uid] && allFollows[currentUser.uid][u.uid];
      return `
        <div class="user-card">
          <div class="post-meta" data-open-user="${escapeHtml(u.uid)}">
            <img class="avatar" src="${escapeHtml(u.photoURL || "")}" alt="" onerror="this.style.visibility='hidden'" />
            <div>
              <strong>${escapeHtml(u.displayName || "名無しさん")}</strong>
              <div class="muted small">フォロー ${countFollowing(u.uid)} / フォロワー ${countFollowers(u.uid)}</div>
            </div>
          </div>
          <p class="post-body small">${escapeHtml(u.bio || "自己紹介はまだありません")}</p>
          <div class="post-footer">
            <button class="btn btn-outline btn-sm" data-open-user="${escapeHtml(u.uid)}">Infoを見る</button>
            ${!isMe && currentUser ? `
              <button class="btn ${isFollowing ? "btn-outline" : "btn-primary"} btn-sm" data-follow="${escapeHtml(u.uid)}">
                ${isFollowing ? "フォロー中" : "フォローする"}
              </button>
            ` : ""}
          </div>
        </div>
      `;
    })
    .join("");

  els.usersList.querySelectorAll("[data-open-user]").forEach((el) => {
    el.addEventListener("click", () => openProfileModal(el.dataset.openUser));
  });
  els.usersList.querySelectorAll("[data-follow]").forEach((btn) => {
    btn.addEventListener("click", () => toggleFollow(btn.dataset.follow));
  });
}

function renderAll() {
  renderPosts();
  renderUsers();
  renderRanking();
}

// Account Info / ユーザーInfo
els.accountInfoBtn.addEventListener("click", () => {
  if (currentUser) openProfileModal(currentUser.uid);
});

function openProfileModal(uid) {
  const user = allUsers[uid];
  if (!user) return;
  const isMe = currentUser && currentUser.uid === uid;
  const isFollowing = currentUser && allFollows[currentUser.uid] && allFollows[currentUser.uid][uid];

  els.profileModalHeading.textContent = isMe ? "Account Info" : "ユーザーInfo";
  els.profileHeader.innerHTML = `
    <img class="avatar-lg" src="${escapeHtml(user.photoURL || "")}" alt="" onerror="this.style.visibility='hidden'" />
    <div>
      <h3 style="margin:0;">${escapeHtml(user.displayName || "名無しさん")}</h3>
      <p class="muted small" style="margin:4px 0;">${escapeHtml(user.bio || "自己紹介はまだありません")}</p>
      <p class="small" style="margin:4px 0;">フォロー ${countFollowing(uid)} / フォロワー ${countFollowers(uid)}</p>
      ${!isMe && currentUser ? `
        <button id="modalFollowBtn" class="btn ${isFollowing ? "btn-outline" : "btn-primary"} btn-sm">
          ${isFollowing ? "フォロー中" : "フォローする"}
        </button>
      ` : ""}
    </div>
  `;

  if (!isMe && currentUser) {
    const mf = document.getElementById("modalFollowBtn");
    if (mf) {
      mf.addEventListener("click", async () => {
        await toggleFollow(uid);
        openProfileModal(uid);
      });
    }
  }

  els.profileEditArea.classList.toggle("hidden", !isMe);
  if (isMe) {
    els.profileDisplayName.value = user.displayName || "";
    els.profileBio.value = user.bio || "";
  }

  const userPosts = Object.values(allPosts)
    .filter((p) => p.uid === uid)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  els.profilePostsHeading.textContent = `${isMe ? "自分の投稿" : "投稿一覧"} (${userPosts.length}件)`;
  els.profilePostsList.innerHTML = userPosts.length
    ? userPosts.map(createPostCardHtml).join("")
    : `<p class="muted">まだ投稿がありません。</p>`;
  bindPostCardEvents(els.profilePostsList);

  openModal("profileModal");
}

els.saveProfileBtn.addEventListener("click", async () => {
  if (!currentUser) return;
  const displayName = els.profileDisplayName.value.trim() || "名無しさん";
  const bio = els.profileBio.value.trim();
  await db.ref(`users/${currentUser.uid}`).update({ displayName, bio });
  alert("プロフィールを保存しました！");
  openProfileModal(currentUser.uid);
});
