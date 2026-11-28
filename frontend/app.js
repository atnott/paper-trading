const API_BASE_URL = '/api/v1'; 

const authSection = document.getElementById('auth-section');
const profileSection = document.getElementById('profile-section');
const authForm = document.getElementById('auth-form');
const errorBox = document.getElementById('error-box');
const logoutBtn = document.getElementById('logout-btn');

function showError(message) {
  if (!message) {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
    return;
  }
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
}

function showAuthScreen() {
  profileSection.classList.add('hidden');
  authSection.classList.remove('hidden');
}

function showProfileScreen(user) {
  document.getElementById('user-email').textContent = user.email;
  document.getElementById('user-role').textContent = user.role;
  document.getElementById('user-id').textContent = user.id;
  document.getElementById('user-created').textContent = new Date(user.created_at).toLocaleString('ru-RU');

  showError(null);
  authSection.classList.add('hidden');
  profileSection.classList.remove('hidden');
}

function parseErrorDetail(data, status) {
  if (status === 429) {
    return 'Слишком много попыток! Подождите минуту.';
  }
  if (!data || !data.detail) {
    return `Ошибка сервера (код ${status})`;
  }
  if (Array.isArray(data.detail)) {
    return data.detail.map((err) => `${err.loc.at(-1)}: ${err.msg}`).join('; ');
  }
  return data.detail;
}

async function loadProfile() {
  const token = localStorage.getItem('access_token');
  if (!token) {
    showAuthScreen();
    return;
  }

  try {
    const response = await fetch(`${API_BASE_URL}/users/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      localStorage.removeItem('access_token');
      const data = await response.json().catch(() => null);
      showAuthScreen();
      showError(parseErrorDetail(data, response.status));
      return;
    }

    const user = await response.json();
    showProfileScreen(user);
  } catch (err) {
    showError('Не удалось подключиться к серверу');
  }
}

authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(null);
  
    const action = event.submitter?.dataset.action || 'login';
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
  
    try {

        const response = await fetch(`${API_BASE_URL}/auth/${action}`, {
            method: 'POST',
            headers: {
            'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email, password }),
        });
    
        const data = await response.json().catch(() => null);
    
        if (!response.ok) {
            showError(parseErrorDetail(data, response.status));
            return;
        }
    
        localStorage.setItem('access_token', data.access_token);
        authForm.reset();
        await loadProfile();
        } catch (err) {
        showError('Сетевая ошибка');
        }
});

logoutBtn.addEventListener('click', () => {
    localStorage.removeItem('access_token');
    showError(null);
    showAuthScreen();
});

loadProfile();
