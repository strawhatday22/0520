/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// ==========================================
// 1~3. FIREBASE SDK 불러오기 및 기본 설정
// ==========================================

// Firebase v10+ 모듈형 CDN 방식의 SDK 임포트
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import { getFirestore, collection, doc, addDoc, updateDoc, deleteDoc, getDocs, query, orderBy, where, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js';
import { getAuth, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';

/**
 * [배포용 고정 플레이스홀더]
 * 필수 지침 7번에 따라, 기본 설정은 사용자가 직접 교체가 가능하도록 placeholder로 표기했습니다.
 * 실제 사용 시 아래의 값을 발급받은 실제 Firebase 프로젝트 설정 정보로 덮어쓰거나, 
 * 앱 우측 상단 '설정(톱니바퀴)' 단추를 이용해 간편히 브라우저에 임시 저장(localStorage)해 쓸 수 있습니다.
 */
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// 실사용 전역 컴포넌트 레퍼런스
let app, db, storage, auth;
let currentUser = null;
let isRealFirebase = false; // 실제 Firebase 활성화 상태 연계

// 전역 로딩 데이터 및 상태 캐시
let allRecords = [];
let selectedImageFile = null;

// ==========================================
// 1. Firebase 초기화 흐름
// ==========================================
async function initFirebaseApp() {
  let configToUse = null;

  // 1순위: firebase-applet-config.json 자동 연동 체크
  try {
    const response = await fetch('/firebase-applet-config.json');
    if (response.ok) {
      configToUse = await response.json();
      console.log("✔️ [Firebase] 프로젝트 정보(firebase-applet-config.json)를 자동으로 백엔드 연결 완료!");
    }
  } catch (err) {
    console.log("ℹ️ 자동 설정 파일을 읽을 수 없어 기존 로컬 드라이브 설정을 유지합니다.");
  }

  // 2순위: 로컬 스토리지에 유저가 임의 저장해놓은 실시간 Firebase 정보가 있는지 체크
  if (!configToUse) {
    const savedConfigStr = localStorage.getItem('user_firebase_config');
    if (savedConfigStr) {
      try {
        configToUse = JSON.parse(savedConfigStr);
      } catch (e) {
        console.error("저장된 Firebase 설정값 파싱 실패, 기본값으로 로드합니다.", e);
      }
    }
  }

  // 3순위: 디폴트 플레이스홀더 설정
  if (!configToUse) {
    configToUse = firebaseConfig;
  }

  // 기본 플레이스홀더 값 혹은 유저 입력이 기본값이 아닌 유효한 키들인지 식별
  const hasValidConfig = configToUse && 
                         configToUse.apiKey && 
                         configToUse.apiKey !== "YOUR_API_KEY" && 
                         configToUse.projectId && 
                         configToUse.projectId !== "YOUR_PROJECT_ID";

  if (hasValidConfig) {
    try {
      app = initializeApp(configToUse);
      db = configToUse.firestoreDatabaseId ? getFirestore(app, configToUse.firestoreDatabaseId) : getFirestore(app);
      storage = getStorage(app);
      auth = getAuth(app);
      isRealFirebase = true;
      console.log("✔️ [Firebase] 실시간 클라우드 데이터베이스 및 저장소에 연결 완료!");
      document.getElementById('config-banner').classList.add('hidden');
      setupAuthListener();
    } catch (error) {
      console.error("✖️ [Firebase] 외부 연결 로딩 오류:", error);
      showToast("Firebase 연결에 실패했습니다. 설정을 확인해주세요.", "error");
    }
  } else {
    // 만약 유저 키가 없으면, 안전하게 로컬 실물 디바이스 데이터베이스(LocalStorage) 복합 구현체로 구동
    isRealFirebase = false;
    console.warn("⚠️ [데모 모드] Firebase 설정값이 유효하지 않아 로컬 드라이브 에뮬레이터 모드로 부팅합니다.");
    document.getElementById('config-banner').classList.remove('hidden');
    
    // 모달창 내 인풋창들에 기존 로컬스토리지 소스 있으면 세팅해두기
    const savedConfigStr = localStorage.getItem('user_firebase_config');
    if (savedConfigStr) {
      const savedObj = JSON.parse(savedConfigStr);
      fillConfigInputForm(savedObj);
    }
    
    // 데모 상태 UI 렌더링
    const authContainer = document.getElementById('auth-container');
    if (authContainer) {
      authContainer.innerHTML = `
        <span class="text-xs bg-amber-50 text-amber-600 border border-amber-200 px-3 py-1.5 rounded-full font-semibold select-none">
          데모 모드 (로컬 저장소)
        </span>
      `;
    }
  }
}

// ==========================================
// Firebase Auth 세부 제어 및 마운트 리스너
// ==========================================
function setupAuthListener() {
  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    const authContainer = document.getElementById('auth-container');
    if (!authContainer) return;

    if (user) {
      // 로그인 상태
      const photoURL = user.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=' + user.uid;
      const displayName = user.displayName || '소중한 기록가';
      authContainer.innerHTML = `
        <div class="flex items-center gap-2 sm:gap-3 bg-white border border-slate-200 px-3 py-1.5 rounded-full shadow-2xs">
          <img src="${photoURL}" alt="${displayName}" class="w-6 h-6 rounded-full object-cover">
          <span class="text-xs font-semibold text-slate-700 hidden sm:inline">${displayName}</span>
          <button onclick="handleSignOut()" class="text-xs text-rose-500 hover:text-rose-600 font-medium transition-colors cursor-pointer ml-1 animate-pulse">
            로그아웃
          </button>
        </div>
      `;
      // 실시간 클라우드 DB 리패치
      loadRecordsList();
    } else {
      // 로그아웃 상태
      authContainer.innerHTML = `
        <button onclick="handleSignInWithGoogle()" class="flex items-center gap-1.5 bg-teal-500 hover:bg-teal-600 text-white text-xs font-bold px-4 py-2 rounded-full shadow-md shadow-teal-500/10 cursor-pointer transition-all">
          <i data-lucide="log-in" class="w-3.5 h-3.5"></i>
          <span>Google 로그인</span>
        </button>
      `;
      if (window.lucide) {
        lucide.createIcons();
      }
      // 데모 유인
      loadRecordsList();
    }
  });
}

window.handleSignInWithGoogle = async function() {
  if (!isRealFirebase) {
    showToast("Firebase가 비활성화 상태이거나 데모 모드입니다.", "warning");
    return;
  }
  try {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
    showToast("성공적으로 로그인되었습니다!", "success");
  } catch (error) {
    console.error("로그인 오류:", error);
    showToast("로그인 실패: " + error.message, "error");
  }
};

window.handleSignOut = async function() {
  if (!isRealFirebase) return;
  try {
    await signOut(auth);
    showToast("안전하게 로그아웃되었습니다.", "info");
  } catch (error) {
    console.error("로그아웃 오류:", error);
    showToast("로그아웃 실패: " + error.message, "error");
  }
};

// 모달 설정창 채워넣기 보조 기법
function fillConfigInputForm(config) {
  if (!config) return;
  document.getElementById('cfg-apiKey').value = config.apiKey || "";
  document.getElementById('cfg-projectId').value = config.projectId || "";
  document.getElementById('cfg-storageBucket').value = config.storageBucket || "";
  document.getElementById('cfg-authDomain').value = config.authDomain || "";
  document.getElementById('cfg-messagingSenderId').value = config.messagingSenderId || "";
  document.getElementById('cfg-appId').value = config.appId || "";
}

// UI 바인딩된 설정 수동 입력 적용 및 새로고침
window.saveUserFirebaseConfig = function() {
  const customConfig = {
    apiKey: document.getElementById('cfg-apiKey').value.trim(),
    projectId: document.getElementById('cfg-projectId').value.trim(),
    storageBucket: document.getElementById('cfg-storageBucket').value.trim(),
    authDomain: document.getElementById('cfg-authDomain').value.trim(),
    messagingSenderId: document.getElementById('cfg-messagingSenderId').value.trim(),
    appId: document.getElementById('cfg-appId').value.trim()
  };

  if (!customConfig.apiKey || !customConfig.projectId || !customConfig.storageBucket) {
    showToast("필수 입력 항목(* apiKey, projectId, storageBucket)을 입력해주세요.", "error");
    return;
  }

  localStorage.setItem('user_firebase_config', JSON.stringify(customConfig));
  showToast("설정이 저장되었습니다. 페이지를 새로고침하여 Firebase에 직접 연결합니다.", "success");
  setTimeout(() => {
    window.location.reload();
  }, 1200);
};

// 설정 초기로 리셋하고 임시 데모 모드 복귀
window.resetConfigToDefault = function() {
  localStorage.removeItem('user_firebase_config');
  showToast("Firebase 연동 정보가 파기되었습니다. 데모 모드로 돌아갑니다.", "info");
  setTimeout(() => {
    window.location.reload();
  }, 1200);
};


// ==========================================
// 4. 기록 저장 함수 (기입 유효성 및 통합 처리)
// ==========================================
window.submitRecordForm = async function() {
  const dateInput = document.getElementById('record-date');
  const titleInput = document.getElementById('record-title');
  const moodInput = document.getElementById('record-mood');
  const contentInput = document.getElementById('record-content');
  const editIdInput = document.getElementById('edit-record-id');

  // 필수 요건 검증
  const recordDate = dateInput.value;
  const recordTitle = titleInput.value.trim();
  const recordMood = moodInput.value;
  const recordContent = contentInput.value.trim();

  if (!recordDate || !recordTitle || !recordMood || !recordContent) {
    showToast("필수 입력란(* 날짜, 제목, 감정, 사색내용)을 모두 작성해주세요.", "warning");
    return;
  }

  // 버튼 비활성화를 통한 다중 발송 락킹 (중복 클릭 원천 방지)
  const submitBtn = document.getElementById('btn-submit');
  const originalBtnHtml = submitBtn.innerHTML;
  submitBtn.disabled = true;
  submitBtn.innerHTML = `<span class="inline-block loader"></span> <span class="text-sm">처리 중...</span>`;

  try {
    const isEditMode = !!editIdInput.value;
    
    let imageUrl = "";
    let imageName = "";
    let imagePath = "";

    // 1) 신규 업로드할 로컬 이미지 파일이 정해진 상태일 때
    if (selectedImageFile) {
      // 이미지 업로드 공용 함수 연계 구동
      const uploaded = await uploadImageFile(selectedImageFile);
      imageUrl = uploaded.url;
      imageName = uploaded.name;
      imagePath = uploaded.path;
    } else if (isEditMode) {
      // 수정 모드이면서 신규 사진은 올리지 않은 경우, 기존 메타정보들을 그대로 지탱
      imageUrl = document.getElementById('existing-image-url').value;
      imageName = document.getElementById('existing-image-name').value;
      imagePath = document.getElementById('existing-image-path').value;
    }

    if (isEditMode) {
      // 수정 저장 분기
      await saveEditRecord(editIdInput.value, {
        date: recordDate,
        title: recordTitle,
        mood: recordMood,
        content: recordContent,
        imageUrl: imageUrl,
        imageName: imageName,
        imagePath: imagePath
      });
    } else {
      // 신규 저장 분기
      await saveNewRecord({
        date: recordDate,
        title: recordTitle,
        mood: recordMood,
        content: recordContent,
        imageUrl: imageUrl,
        imageName: imageName,
        imagePath: imagePath
      });
    }

    // 일련의 완료 절차 진행
    resetFormState();
    await loadRecordsList(); // 목록 새로고침
  } catch (error) {
    console.error("저장 중 오차 발생:", error);
    showToast("저장하는 동안 치명적인 오류가 일어났습니다. (" + error.message + ")", "error");
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = originalBtnHtml;
  }
};

// 신규 문서를 안전하게 밀어넣기
async function saveNewRecord(data) {
  if (isRealFirebase) {
    if (!currentUser) {
      showToast("실시간 클라우드 저장을 위해서는 먼저 Google 로그인을 진행해 주세요.", "warning");
      // 수동으로 로그인창 활성화 유도
      handleSignInWithGoogle();
      return;
    }
    try {
      const recordsCol = collection(db, 'records');
      await addDoc(recordsCol, {
        date: data.date,
        title: data.title,
        mood: data.mood,
        content: data.content,
        imageUrl: data.imageUrl,
        imageName: data.imageName,
        imagePath: data.imagePath,
        userId: currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      showToast("오늘 하루를 마음속 깊은 서랍에 안전하게 소장하였습니다.", "success");
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'records');
    }
  } else {
    // 로컬스토리지 시뮬레이터 수행
    const mockList = getMockDatabase();
    const newDoc = {
      id: "mock_" + Date.now().toString(),
      date: data.date,
      title: data.title,
      mood: data.mood,
      content: data.content,
      imageUrl: data.imageUrl, // base64 또는 공란
      imageName: data.imageName,
      imagePath: data.imagePath,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    mockList.push(newDoc);
    saveMockDatabase(mockList);
    showToast("서랍 저장 완료 (데모: 로컬 저장소 적용)", "success");
  }
}

// ==========================================
// 5. 이미지 업로드 함수 (Firebase Storage 적용)
// ==========================================
async function uploadImageFile(file) {
  const cleanFileName = Date.now() + "_" + file.name.replace(/[^a-zA-Z0-9.\-_]/g, "");
  const saveStoragePath = `images/${cleanFileName}`;

  if (isRealFirebase) {
    try {
      const imageRef = ref(storage, saveStoragePath);
      const snapshot = await uploadBytes(imageRef, file);
      const downloadUrl = await getDownloadURL(snapshot.ref);
      return {
        url: downloadUrl,
        name: file.name,
        path: saveStoragePath
      };
    } catch (err) {
      console.error("Storage 업로드 도중 에러가 감지되었습니다:", err);
      showToast("사진 파일 저장소 전송에 실패하여 로컬 임시 링크로 조율합니다.", "warning");
      // 최적화된 복구용 로컬 파일 링크 반환
      const localFallbackUrl = await convertFileToBase64(file);
      return { url: localFallbackUrl, name: file.name, path: "" };
    }
  } else {
    // 로컬 스토리지 모드에서는 이미지를 빠른 렌더링에 적절한 Base64 데이터 문자열로 즉각 인코딩 처리
    const base64Url = await convertFileToBase64(file);
    return {
      url: base64Url,
      name: file.name,
      path: "local_mock_images/" + cleanFileName
    };
  }
}

// 로컬 파일을 Base64 데이터 URL 캐릭터 스트링으로 변환해주는 비동기 헬퍼
function convertFileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}


// ==========================================
// 6~7. 기록 목록 불러오기 및 최신순 정렬
// ==========================================
window.loadRecordsList = async function() {
  const container = document.getElementById('records-grid');
  const spinner = document.getElementById('loading-spinner');
  const emptyState = document.getElementById('empty-state');
  
  // 목록 비주얼 로딩 시작
  spinner.classList.remove('hidden');
  container.innerHTML = "";
  emptyState.classList.add('hidden');

  try {
    if (isRealFirebase) {
      if (!currentUser) {
        // 로그인 정보가 없다면 데모 로컬스토리지 데이터를 기본으로 반환
        allRecords = getMockDatabase();
        allRecords.sort((a, b) => {
          if (a.date !== b.date) {
            return b.date.localeCompare(a.date);
          }
          return new Date(b.createdAt) - new Date(a.createdAt);
        });
      } else {
        try {
          const recordsCol = collection(db, 'records');
          // Secure List Query matching Firestore Security Rules
          const recordsQuery = query(recordsCol, where('userId', '==', currentUser.uid));
          const querySnapshot = await getDocs(recordsQuery);
          
          allRecords = [];
          querySnapshot.forEach((doc) => {
            const docData = doc.data();
            
            // Timestamp 객체 파싱 후 깔끔하고 일관성 있게 ISO 포맷 데이터 조정화
            let parsedCreatedAt = "";
            if (docData.createdAt && typeof docData.createdAt.toDate === 'function') {
              parsedCreatedAt = docData.createdAt.toDate().toISOString();
            } else if (docData.createdAt) {
              parsedCreatedAt = docData.createdAt;
            }

            allRecords.push({
              id: doc.id,
              ...docData,
              createdAt: parsedCreatedAt
            });
          });

          // 2중 방어선 정렬: 만약 동일 일자일 경우 최신 생성순(createdAt)으로 서브 정렬
          allRecords.sort((a, b) => {
            if (a.date !== b.date) {
              return b.date.localeCompare(a.date); // 날짜 내림차순
            }
            return new Date(b.createdAt || 0) - new Date(a.createdAt || 0); // 생성된 정렬 내림차순
          });

        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'records');
          // 실패 시 로컬에서 불러온 것 상정
          allRecords = getMockDatabase();
        }
      }
    } else {
      // 로컬스토리지 모드 정렬 로드
      allRecords = getMockDatabase();
      allRecords.sort((a, b) => {
        if (a.date !== b.date) {
          return b.date.localeCompare(a.date);
        }
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
    }

    // 렌더링 단계 진입
    renderFilteredRecords();

  } catch (error) {
    console.error("데이터 로딩 중 이상 감지:", error);
    container.innerHTML = `<div class="text-center text-red-500 py-6 text-sm">기억 목록을 파악하는 실시간 스트림 파이프에서 탈선 오류가 보고되었습니다.</div>`;
  } finally {
    spinner.classList.add('hidden');
  }
};


// ==========================================
// 8~9. 제목, 기록 내용 검색 및 기분 필터링 기능 (동시 대응)
// ==========================================
function renderFilteredRecords() {
  const container = document.getElementById('records-grid');
  const emptyState = document.getElementById('empty-state');
  const statsSummarySpan = document.getElementById('stats-summary');

  // 검색 인풋창 및 감정 필터링 값 입수
  const searchQuery = document.getElementById('filter-search').value.toLowerCase().trim();
  const selectedMoodFilter = document.getElementById('filter-mood').value;

  // 동시 연산 처리 필터
  const filtered = allRecords.filter(item => {
    // 기분 조건 부합 여부
    const matchMood = !selectedMoodFilter || item.mood === selectedMoodFilter;
    
    // 키워드 조건 부합 여부 (제목 혹은 내용에 문자열 포함 여부 체크)
    const matchSearch = !searchQuery || 
                        (item.title && item.title.toLowerCase().includes(searchQuery)) || 
                        (item.content && item.content.toLowerCase().includes(searchQuery));
    
    return matchMood && matchSearch;
  });

  // 요약부 텍스트 가시화 갱신
  statsSummarySpan.innerHTML = `
    <span class="font-semibold text-teal-600">${filtered.length}개</span>의 조각난 일기장 기록 
    ${selectedMoodFilter ? `[기분: ${selectedMoodFilter}]` : ''} 
    ${searchQuery ? `[검색: ${searchQuery}]` : ''}
  `;

  if (filtered.length === 0) {
    container.innerHTML = "";
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  
  // 요소 단위 개별 카드 구축
  let cardsHtml = "";
  filtered.forEach(record => {
    // 기분별 고유 매치 등급 래핑
    const moodStyleClass = getMoodStyleClass(record.mood);
    const moodEmoji = getMoodEmoji(record.mood);
    
    // 내용 줄바꿈 연동 변환
    const escapedContent = escapeHtml(record.content).replace(/\n/g, '<br>');
    const escapedTitle = escapeHtml(record.title);
    const escapedImageName = record.imageName ? escapeHtml(record.imageName) : "";

    cardsHtml += `
      <article class="record-card bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-md border border-slate-200 flex flex-col fade-in" id="card-${record.id}">
        
        <!-- 이미지 섹션 (조건부 카드 윗줄 탑재) -->
        ${record.imageUrl ? `
          <div class="w-full relative h-48 md:h-64 overflow-hidden bg-slate-50 flex items-center justify-center">
            <img src="${record.imageUrl}" alt="${escapedImageName}" class="w-full h-full object-cover select-none" referrerPolicy="no-referrer">
            <div class="absolute inset-0 bg-gradient-to-t from-slate-900/10 to-transparent"></div>
          </div>
        ` : ""}
        
        <!-- 카드 메인 바디 -->
        <div class="p-5 sm:p-6 space-y-4">
          
          <!-- 일기 메타 구조 -->
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-500 font-mono">
              <i data-lucide="clock" class="w-3.5 h-3.5 text-slate-400"></i>
              <span>${record.date}</span>
            </div>
            
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${moodStyleClass}">
              <span>${moodEmoji}</span>
              <span>${record.mood}</span>
            </span>
          </div>
          
          <!-- 타이틀 및 기술구 -->
          <div class="space-y-2">
            <h3 class="text-base sm:text-lg font-bold text-slate-800 leading-snug">
              ${escapedTitle}
            </h3>
            <p class="text-slate-600 text-sm leading-relaxed whitespace-pre-line break-all">
              ${escapedContent}
            </p>
          </div>
          
          <!-- 조작 툴바 라인 -->
          <div class="pt-4 border-t border-slate-100 flex items-center justify-end gap-1 text-xs">
            <button onclick="startEditRecord('${record.id}')" class="flex items-center gap-1 text-slate-500 hover:text-teal-600 hover:bg-teal-50 px-3 py-2 rounded-lg transition-all duration-200 cursor-pointer">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
              <span>수정</span>
            </button>
            <button onclick="deleteRecord('${record.id}')" class="flex items-center gap-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 px-3 py-2 rounded-lg transition-all duration-200 cursor-pointer">
              <i data-lucide="trash border-none" class="w-3.5 h-3.5"></i>
              <span>삭제</span>
            </button>
          </div>
        </div>
      </article>
    `;
  });

  container.innerHTML = cardsHtml;
  
  // Lucide 아이콘을 동적으로 다시 렌더해줌으로써 신규 카드 속 리소스 적용
  if (window.lucide) {
    lucide.createIcons();
  }
}

// 실시간 검색창 디바운싱 처리 대용 함수
window.applyFilters = function() {
  renderFilteredRecords();
};


// ==========================================
// 10. 수정 시작 함수
// ==========================================
window.startEditRecord = function(id) {
  // 캐싱된 전체 로드 배열 중에서 일치 아이템 식별
  const target = allRecords.find(item => item.id === id);
  if (!target) {
    showToast("수정하려는 데이터를 로드 파일에서 찾을 수 없습니다.", "error");
    return;
  }

  // 1) 헤더 및 문맥 수정 상황 표면 전환
  document.getElementById('form-title').innerText = "생각 기록 수정하기";
  document.getElementById('edit-indicator').classList.remove('hidden');
  document.getElementById('btn-submit-text').innerText = "수정 저장하기";
  document.getElementById('btn-cancel').classList.remove('hidden');

  // 2) 인풋 구성 세팅
  document.getElementById('edit-record-id').value = id;
  document.getElementById('record-date').value = target.date;
  document.getElementById('record-title').value = target.title;
  document.getElementById('record-content').value = target.content;

  // 기분 주입 및 고유 마크 리프레시
  selectMood(target.mood);

  // 3) 이미지의 과거 유물 유지
  if (target.imageUrl) {
    document.getElementById('existing-image-url').value = target.imageUrl;
    document.getElementById('existing-image-path').value = target.imagePath || "";
    document.getElementById('existing-image-name').value = target.imageName || "";

    // 미리보기 패널 즉시 세팅
    const dropzonePrompt = document.getElementById('dropzone-prompt');
    const dropzonePreview = document.getElementById('dropzone-preview');
    const previewImg = document.getElementById('image-preview-element');
    const previewFilename = document.getElementById('preview-filename');

    dropzonePrompt.classList.add('hidden');
    dropzonePreview.classList.remove('hidden');
    previewImg.src = target.imageUrl;
    previewFilename.innerText = target.imageName || "기존 업로드된 일상 기록 사진";
  } else {
    clearSelectedImage(null);
  }

  // 최상단 폼으로 화면 스무스 바인딩 이동 (시각성 배려)
  document.getElementById('record-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  showToast("선택된 내용이 수정 서랍으로 호출되었습니다.", "info");
};


// ==========================================
// 11. 수정 저장 함수 (Firestore 및 Storage 교체)
// ==========================================
async function saveEditRecord(id, updatedData) {
  if (isRealFirebase) {
    try {
      const recordDocRef = doc(db, 'records', id);
      
      // 만약 신규 이미지가 들어와서 이전에 존재하던 파일은 교체 탈락해야 하는 경우 검수 및 비동기 사후 처리
      const oldStoragePath = document.getElementById('existing-image-path').value;
      const isNewImageUploaded = selectedImageFile && oldStoragePath;

      if (isNewImageUploaded) {
        // 기존 파일 Storage에서 연쇄 삭제 시도 (예외는 안전 회수 방침)
        try {
          const oldFileRef = ref(storage, oldStoragePath);
          await deleteObject(oldFileRef);
          console.log("✔️ [Firebase Storage] 이전 이미지 안전 제거 완료:", oldStoragePath);
        } catch (ex) {
          console.warn("Storage 원천 문서 스토리지 훼손 미기동 (예외 처리 후 무시):", ex);
        }
      }

      await updateDoc(recordDocRef, {
        date: updatedData.date,
        title: updatedData.title,
        mood: updatedData.mood,
        content: updatedData.content,
        imageUrl: updatedData.imageUrl,
        imageName: updatedData.imageName,
        imagePath: updatedData.imagePath,
        userId: currentUser.uid,
        updatedAt: serverTimestamp()
      });

      showToast("소장된 하루 서랍의 한 줄을 아름답게 개정했습니다.", "success");
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `records/${id}`);
    }
  } else {
    // 로컬 시뮬레이터 수정 저장
    const mockList = getMockDatabase();
    const idx = mockList.findIndex(x => x.id === id);
    if (idx !== -1) {
      mockList[idx].date = updatedData.date;
      mockList[idx].title = updatedData.title;
      mockList[idx].mood = updatedData.mood;
      mockList[idx].content = updatedData.content;
      mockList[idx].imageUrl = updatedData.imageUrl;
      mockList[idx].imageName = updatedData.imageName;
      mockList[idx].imagePath = updatedData.imagePath;
      mockList[idx].updatedAt = new Date().toISOString();
      saveMockDatabase(mockList);
      showToast("서랍 정보 갱신 완료 (데모: 로컬 저장)", "success");
    }
  }
}


// ==========================================
// 12. 수정 취소 함수
// ==========================================
window.resetFormState = function() {
  document.getElementById('form-title').innerText = "오늘의 일기 담소";
  document.getElementById('edit-indicator').classList.add('hidden');
  document.getElementById('btn-submit-text').innerText = "기록 저장하기";
  document.getElementById('btn-cancel').classList.add('hidden');

  // 히든 영역 파괴
  document.getElementById('edit-record-id').value = "";
  document.getElementById('existing-image-url').value = "";
  document.getElementById('existing-image-path').value = "";
  document.getElementById('existing-image-name').value = "";

  // 입력값 시원하게 청소
  clearFormInputs();
};


// ==========================================
// 13. 삭제 함수 (확인/보안 취급 및 연쇄 파기)
// ==========================================
window.deleteRecord = async function(id) {
  const target = allRecords.find(item => item.id === id);
  if (!target) return;

  const userConfirm = confirm(`[${target.date}] 기록을 정말 깊은 망각 속으로 삭제하실 생각입니까?\n이 결정은 돌이킬 수 없습니다.`);
  if (!userConfirm) return;

  try {
    if (isRealFirebase) {
      // 1) Storage에 할당된 파일 리소스가 실재할 경우 선제 소멸 돌입
      if (target.imagePath) {
        try {
          const imageRef = ref(storage, target.imagePath);
          await deleteObject(imageRef);
          console.log("✔️ [Storage] 카드 탑재 연고 사진 삭제 무탈처리 완료.");
        } catch (storageErr) {
          // 기획 사양 13번 강령 수용: Storage 리소스 소실 해제가 비록 오류나도 Firestore 타겟 필드는 온전히 진행
          console.error("⚠️ [Storage 예외] 잔여 미디어 파쇄는 일시 우회합니다. 문서 폐기는 속행합니다:", storageErr);
        }
      }

      // 2) Firestore 정식 쿼리 처리
      try {
        const recordDocRef = doc(db, 'records', id);
        await deleteDoc(recordDocRef);
        showToast("당신의 마음 서랍 한 칸을 슬기롭고 깨끗하게 지웠습니다.", "success");
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `records/${id}`);
      }
    } else {
      // 에뮬레이터 지우기 가동
      const mockList = getMockDatabase();
      const updatedList = mockList.filter(x => x.id !== id);
      saveMockDatabase(updatedList);
      showToast("일상 일기를 완전히 소거시켰습니다. (로컬 적용)", "success");
    }

    // 수정 도중 삭제 버튼을 눌렀다면, 상태 혼동 방지를 위해 양식 강제 리셋
    const currentEditingId = document.getElementById('edit-record-id').value;
    if (currentEditingId === id) {
      resetFormState();
    }

    await loadRecordsList(); // 가변 갱신 반영
  } catch (ex) {
    console.error("삭제 소환 중 이상 경보:", ex);
    showToast("파기 명령 실행 불가 오류: " + ex.message, "error");
  }
};


// ==========================================
// 14. 입력값 초기화 함수
// ==========================================
function clearFormInputs() {
  document.getElementById('record-form').reset();
  
  // 감성 세팅 디폴트로 재설정
  document.getElementById('record-mood').value = "";
  const moodButtons = document.querySelectorAll('#mood-selector-grid .mood-badge-btn');
  moodButtons.forEach(btn => btn.classList.remove('selected'));

  // 사진 업로드 컴포넌트 복원
  clearSelectedImage(null);

  // 날짜 필드는 지연 동작을 막기 위해 오늘 현지 날짜로 자동 유화 리셋
  setTodayAsDefaultDate();
}


// ==========================================
// 15. 사용자 알림 메시지 함수 (초경량 토스트)
// ==========================================
function showToast(message, type = "success") {
  const toast = document.getElementById('toast');
  const toastIcon = document.getElementById('toast-icon');
  const toastMsg = document.getElementById('toast-message');

  toastMsg.innerText = message;

  // 비주얼 마크 속성 분별화
  let bgClass = "bg-slate-950 border-slate-800 text-white";
  let iconHtml = ``;

  switch(type) {
    case "success":
      bgClass = "bg-emerald-950 border-emerald-900 text-emerald-100";
      iconHtml = `<i data-lucide="check-circle" class="w-4 h-4 text-emerald-400"></i>`;
      break;
    case "error":
      bgClass = "bg-rose-950 border-rose-900 text-rose-100";
      iconHtml = `<i data-lucide="alert-octagon" class="w-4 h-4 text-rose-400"></i>`;
      break;
    case "warning":
      bgClass = "bg-amber-950 border-amber-900 text-amber-100";
      iconHtml = `<i data-lucide="alert-triangle" class="w-4 h-4 text-amber-400"></i>`;
      break;
    case "info":
    default:
      bgClass = "bg-sky-950 border-sky-900 text-sky-100";
      iconHtml = `<i data-lucide="info" class="w-4 h-4 text-sky-400"></i>`;
      break;
  }

  // 클래스 가변 가라앉히기 리팩토링
  toast.className = `fixed bottom-6 right-6 z-50 transform transition-all duration-300 max-w-sm flex items-center gap-2 px-4 py-3 border rounded-2xl shadow-xl shadow-black/10 ${bgClass}`;
  toastIcon.innerHTML = iconHtml;

  if (window.lucide) {
    lucide.createIcons();
  }

  // 액션 활성화 슬라이드 효과
  toast.classList.remove('translate-y-12', 'opacity-0', 'pointer-events-none');
  
  // 지체 후 사멸
  setTimeout(() => {
    toast.classList.add('translate-y-12', 'opacity-0', 'pointer-events-none');
  }, 3500);
}


// ==========================================
// 16. XSS 방지를 위한 escapeHtml 함수 (보안 위생)
// ==========================================
function escapeHtml(text) {
  if (!text) return "";
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, function(m) { return map[m]; });
}


// ==========================================
// 인터랙티브 보조 서브 인터페이스 헬퍼
// ==========================================

// 다이어리 전용 오늘 날짜 정식 바인딩 (YYYY-MM-DD 한국 기준 안전 산출)
function setTodayAsDefaultDate() {
  const dateField = document.getElementById('record-date');
  if (dateField) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    dateField.value = `${yyyy}-${mm}-${dd}`;
  }
}

// 감성 태그 선택에 따른 비주얼 세부 조절
window.selectMood = function(moodName) {
  const hiddenInput = document.getElementById('record-mood');
  hiddenInput.value = moodName;

  const moodButtons = document.querySelectorAll('#mood-selector-grid .mood-badge-btn');
  moodButtons.forEach(btn => {
    if (btn.getAttribute('data-mood') === moodName) {
      btn.classList.add('selected');
    } else {
      btn.classList.remove('selected');
    }
  });
};

// 드래그앤드롭 이벤트 바인딩 처리
function setupDragAndDrop() {
  const dropzone = document.getElementById('upload-dropzone');
  
  if(!dropzone) return;

  ['dragenter', 'dragover'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('dragover');
    }, false);
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('dragover');
    }, false);
  });

  dropzone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    
    if (files && files.length > 0) {
      const fileInput = document.getElementById('record-image');
      fileInput.files = files; // 파일 객체 수동 승계
      
      const syntheticEvent = { target: { files: files } };
      handleImageSelect(syntheticEvent);
    }
  }, false);
}

// 로컬 사진 파일 선택 처리 단추
window.handleImageSelect = function(event) {
  const files = event.target?.files || event.files;
  if (!files || files.length === 0) return;

  const file = files[0];
  
  // 가볍게 용량 확인 (최대 4MB 권유)
  if (file.size > 4 * 1024 * 1024) {
    showToast("용량이 큰 고화질 이미지는 기록장에 보관하기 부적합합니다 (4MB 이하 권장).", "warning");
    return;
  }

  selectedImageFile = file;

  // 미리보기 생성
  const reader = new FileReader();
  reader.onload = function(e) {
    const dropzonePrompt = document.getElementById('dropzone-prompt');
    const dropzonePreview = document.getElementById('dropzone-preview');
    const previewImg = document.getElementById('image-preview-element');
    const previewFilename = document.getElementById('preview-filename');

    dropzonePrompt.classList.add('hidden');
    dropzonePreview.classList.remove('hidden');
    previewImg.src = e.target.result;
    previewFilename.innerText = file.name;
    
    showToast("이미지가 성공적으로 결속되었습니다.", "info");
  };
  reader.readAsDataURL(file);
};

// 업로드 대기중 이미지 해제 처리용 단추
window.clearSelectedImage = function(event) {
  if (event) {
    event.stopPropagation();
    event.preventDefault();
  }

  selectedImageFile = null;
  document.getElementById('record-image').value = "";

  const dropzonePrompt = document.getElementById('dropzone-prompt');
  const dropzonePreview = document.getElementById('dropzone-preview');
  const previewImg = document.getElementById('image-preview-element');
  const previewFilename = document.getElementById('preview-filename');

  dropzonePrompt.classList.remove('hidden');
  dropzonePreview.classList.add('hidden');
  previewImg.src = "#";
  previewFilename.innerText = "";
  
  // 수정할 때 삭제했다면 히든 인풋 정보도 정리
  document.getElementById('existing-image-url').value = "";
  document.getElementById('existing-image-path').value = "";
  document.getElementById('existing-image-name').value = "";
};


// 기분별 데코 클래스 분기
function getMoodStyleClass(mood) {
  switch (mood) {
    case '행복': return 'mood-happy';
    case '평온': return 'mood-calm';
    case '설렘': return 'mood-excited';
    case '감사': return 'mood-grateful';
    case '피곤': return 'mood-tired';
    case '걱정': return 'mood-worried';
    case '슬픔': return 'mood-sad';
    case '화남': return 'mood-angry';
    default: return 'text-gray-600 bg-gray-100';
  }
}

// 기분별 고유 이모티콘 매핑
function getMoodEmoji(mood) {
  switch (mood) {
    case '행복': return '😊';
    case '평온': return '🌿';
    case '설렘': return '🌸';
    case '감사': return '✨';
    case '피곤': return '💤';
    case '걱정': return '🌫️';
    case '슬픔': return '🌊';
    case '화남': return '🔥';
    default: return '📝';
  }
}


// ==========================================
// 로컬 모크 데이터베이스 구동부 (LocalStorage)
// ==========================================
function getMockDatabase() {
  const localData = localStorage.getItem('mock_journal_records');
  if (!localData) {
    // 테스크용 더미 레코드 초기 제공자 구성
    const defaultData = [
      {
        id: "mock_sample1",
        date: "2026-05-20",
        title: "차분하고 따뜻한 홍차 한 모금",
        mood: "평온",
        content: "시끄러웠던 하루의 번민과 어수선함을 퇴근길 아늑한 카페의 차나무 찻잎으로 적셔 씻어 보냈다. 읊조리는 음악과 찻잔의 김을 응시할 수 있어 참 기분이 복되다.",
        imageUrl: "",
        imageName: "",
        imagePath: "",
        createdAt: new Date(Date.now() - 3600000).toISOString(),
        updatedAt: new Date(Date.now() - 3600000).toISOString()
      },
      {
        id: "mock_sample2",
        date: "2026-05-21",
        title: "프로젝트 릴리즈 완료 직후의 감동",
        mood: "행복",
        content: "수개월 넘게 골치를 앓게 고집을 부렸던 복합 트래커 릴리즈 버그를 완전히 토벌해냈다! 모든 마커가 에러 없이 초록빛으로 발할 때, 팀원들 모두 얼싸안고 환성을 질렀는데 이 짜릿함과 쾌감은 영영 잊지 못하리라.",
        imageUrl: "",
        imageName: "",
        imagePath: "",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ];
    localStorage.setItem('mock_journal_records', JSON.stringify(defaultData));
    return defaultData;
  }
  return JSON.parse(localData);
}

function saveMockDatabase(dataArray) {
  localStorage.setItem('mock_journal_records', JSON.stringify(dataArray));
}


// ==========================================
// 백엔드 시큐리티 에러 전용 가습 기법
// ==========================================
const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified || null,
      isAnonymous: auth?.currentUser?.isAnonymous || null,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo: auth?.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  
  if (error && error.message && error.message.includes("permission-denied")) {
    showToast("데이터베이스 권한(Firestore Rules)이 차단되어 있습니다. 규칙 설정을 승인해주세요.", "error");
  } else {
    showToast("데이터베이스 저장 과정 중 에러가 발생했습니다.", "error");
  }
  
  throw new Error(JSON.stringify(errInfo));
}


// ==========================================
// 생명주기 최초 구동 개시
// ==========================================
async function initApp() {
  await initFirebaseApp();
  setTodayAsDefaultDate();
  setupDragAndDrop();
  if (!isRealFirebase) {
    loadRecordsList();
  }
}

// 윈도우 마운트 타이밍 런처 기동
initApp();
