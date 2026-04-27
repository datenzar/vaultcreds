/* eslint-disable no-console */
/* global browser Notify storePathComponents */

const notify = new Notify(document.querySelector('#notify'))
async function mainLoaded() {
  // get inputs from form elements, server URL, login and password
  const vaultServer = document.getElementById('serverBox')
  const login = document.getElementById('loginBox')
  const auth = document.getElementById('authMount')
  const store = document.getElementById('storeBox')

  // put listener on login button
  document
    .getElementById('authButton')
    .addEventListener('click', authButtonClick, false)
  document
    .getElementById('tokenGrabber')
    .addEventListener('click', tokenGrabberClick, false)
  document
    .getElementById('webLoginButton')
    .addEventListener('click', webLoginClick, false)
  document
    .getElementById('logoutButton')
    .addEventListener('click', logout, false)

  const vaultServerAddress = (await browser.storage.sync.get('vaultAddress'))
    .vaultAddress
  if (vaultServerAddress) {
    vaultServer.value = vaultServerAddress
    vaultServer.parentNode.classList.add('is-dirty')
  }
  const username = (await browser.storage.sync.get('username')).username
  if (username) {
    login.value = username
    login.parentNode.classList.add('is-dirty')
  }
  const authMethod = (await browser.storage.sync.get('authMethod')).authMethod
  if (authMethod) {
    auth.value = authMethod
    auth.parentNode.classList.add('is-dirty')
    updateAuthUI(authMethod)
  }
  const storePath = (await browser.storage.sync.get('storePath')).storePath
  if (storePath) {
    store.value = storePath
    store.parentNode.classList.add('is-dirty')
  }
  const vaultToken = (await browser.storage.local.get('vaultToken')).vaultToken
  if (vaultToken) {
    try {
      await querySecrets(vaultServerAddress, vaultToken, null, storePath)
    } catch (err) {
      notify.clear().error(err.message)
    }
  }
}

function updateAuthUI(authMethod) {
  const usernameLabel = document.getElementById('usernameLabel')
  const passwordLabel = document.getElementById('passwordLabel')
  const authButton = document.getElementById('authButton')
  const tokenGrabber = document.getElementById('tokenGrabber')
  const webLoginButton = document.getElementById('webLoginButton')

  if (authMethod === 'web') {
    // Hide username/password fields for web login
    usernameLabel.style.display = 'none'
    passwordLabel.style.display = 'none'
    authButton.style.display = 'none'
    tokenGrabber.style.display = 'none'
    webLoginButton.style.display = 'inline-block'
  } else {
    // Show username/password fields for ldap/userpass
    usernameLabel.style.display = 'block'
    passwordLabel.style.display = 'block'
    authButton.style.display = 'inline-block'
    tokenGrabber.style.display = 'inline-block'
    webLoginButton.style.display = 'none'
  }
}

document.addEventListener('DOMContentLoaded', function () {
  const authButtons = document.querySelectorAll('.auth-btn')
  const authInput = document.getElementById('authMount')

  // Встановити перший варіант активним за замовчуванням
  authButtons[0].classList.add('active')

  authButtons.forEach((btn) => {
    btn.addEventListener('click', function () {
      // Зняти активність з усіх кнопок
      authButtons.forEach((b) => b.classList.remove('active'))
      // Додати активність натиснутій
      this.classList.add('active')
      // Зберегти значення у приховане поле
      authInput.value = this.dataset.value
      // Update UI based on auth method
      updateAuthUI(this.dataset.value)
    })
  })
})

async function querySecrets(
  vaultServerAddress,
  vaultToken,
  policies,
  storePath
) {
  document.getElementById('login').style.display = 'none'
  document.getElementById('logout').style.display = 'block'
  notify.clear()
  if (policies) {
    notify.info(`Attached policies: <br />${policies.join('<br />')}`, {
      removeOption: true,
    })
  }

  const storeComponents = storePathComponents(storePath)

  let allSecrets = []

  // Спочатку пробуємо отримати всі шляхи
  const fetchList = await fetch(
    `${vaultServerAddress}/v1/${storeComponents.root}/metadata/${storeComponents.subPath}`,
    {
      method: 'LIST',
      headers: {
        'X-Vault-Token': vaultToken,
        'Content-Type': 'application/json',
      },
    }
  )

  if (fetchList.ok) {
    allSecrets = (await fetchList.json()).data.keys
  } else {
    // Немає доступу до кореня — беремо збережені
    allSecrets = (await browser.storage.sync.get('secrets')).secrets || []
  }

  // ЗАВЖДИ перевіряємо доступ до кожного шляху окремо
  const activeSecrets = (await browser.storage.sync.get('secrets')).secrets || []
  const secretList = document.getElementById('secretList')
  secretList.innerHTML = ''

  for (const secret of allSecrets) {
    const item = document.createElement('li')
    item.classList.add('list__item')

    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.name = secret
    checkbox.id = `secret-${secret}`
    checkbox.classList.add('checkbox')

    const label = document.createElement('label')
    label.htmlFor = `secret-${secret}`
    label.textContent = secret
    label.classList.add('label', 'label--checkbox')

    // Перевіряємо доступ
    try {
      const testAccess = await fetch(
        `${vaultServerAddress}/v1/${storeComponents.root}/metadata/${storeComponents.subPath}/${secret}`,
        {
          method: 'LIST',
          headers: {
            'X-Vault-Token': vaultToken,
            'Content-Type': 'application/json',
          },
        }
      )

      if (testAccess.ok) {
        // Є доступ
        if (activeSecrets.includes(secret)) {
          checkbox.checked = true
        }
        checkbox.addEventListener('change', secretChanged, false)
      } else {
        // Немає доступу
        checkbox.disabled = true
        item.classList.add('disabled')
        label.textContent += ' (no access)'
      }
    } catch (err) {
      checkbox.disabled = true
      item.classList.add('disabled')
      label.textContent += ' (error)'
    }

    item.appendChild(checkbox)
    item.appendChild(label)
    secretList.appendChild(item)
  }
}

async function secretChanged(event) {
  const checkbox = event.target
  const item = checkbox.parentElement
  let activeSecrets = (await browser.storage.sync.get('secrets')).secrets || []

  if (!Array.isArray(activeSecrets)) {
    activeSecrets = []
  }

  if (checkbox.checked) {
    const vaultServerAddress = (await browser.storage.sync.get('vaultAddress'))
      .vaultAddress
    const vaultToken = (await browser.storage.local.get('vaultToken'))
      .vaultToken
    if (!vaultToken) {
      throw new Error('secretChanged: Vault Token is empty after login')
    }

    const storePath = (await browser.storage.sync.get('storePath')).storePath
    const storeComponents = storePathComponents(storePath)
    const fetchListOfSecretsForDir = await fetch(
      `${vaultServerAddress}/v1/${storeComponents.root}/metadata/${storeComponents.subPath}/${checkbox.name}`,
      {
        method: 'LIST',
        headers: {
          'X-Vault-Token': vaultToken,
          'Content-Type': 'application/json',
        },
      }
    )
    if (!fetchListOfSecretsForDir.ok) {
      checkbox.checked = false
      checkbox.disabled = true
      item.classList.add('disabled')
      throw new Error(
        `ERROR accessing this field: ${await fetchListOfSecretsForDir.text()}`
      )
    }
    if (activeSecrets.indexOf(checkbox.name) < 0) {
      activeSecrets.push(checkbox.name)
    }
    await browser.storage.sync.set({ secrets: activeSecrets })
  } else {
    for (
      let index = activeSecrets.indexOf(checkbox.name);
      index > -1;
      index = activeSecrets.indexOf(checkbox.name)
    ) {
      activeSecrets.splice(index, 1)
    }
    await browser.storage.sync.set({ secrets: activeSecrets })
  }
}

// invoked after user clicks "login to vault" button, if all fields filled in, and URL passed regexp check.
async function authToVault(
  vaultServer,
  username,
  password,
  authMethod,
  storePath
) {
  const authUrl = `${vaultServer}/v1/auth/${authMethod}/login/${username}`
  const authFetch = await fetch(authUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
  })

  if (!authFetch.ok) {
    throw new Error(
      `Login failed: ${authFetch.status} ${authFetch.statusText}`
    )
  }

  const authResponse = await authFetch.json()
  const vaultToken = authResponse.auth.client_token
  const policies = authResponse.auth.policies

  await browser.storage.local.set({ vaultToken })
  await browser.storage.sync.set({
    vaultAddress: vaultServer,
    username,
    authMethod,
    storePath,
  })

  // Try to extend token TTL to 24h
  try {
    await fetch(`${vaultServer}/v1/auth/token/renew-self`, {
      method: 'POST',
      headers: {
        'X-Vault-Token': vaultToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ increment: '24h' }),
    })
  } catch (err) {
    console.warn('Failed to extend token TTL:', err)
  }

  await querySecrets(vaultServer, vaultToken, policies, storePath)
}

async function authButtonClick() {
  const vaultServer = document.getElementById('serverBox').value
  const username = document.getElementById('loginBox').value
  const password = document.getElementById('passBox').value
  const authMethod = document.getElementById('authMount').value
  const storePath = document.getElementById('storeBox').value

  if (!vaultServer || !username || !password) {
    notify.error('Please fill in all fields')
    return
  }

  if (!/^https?:\/\/.+/.test(vaultServer)) {
    notify.error('Vault server URL must start with http:// or https://')
    return
  }

  try {
    await authToVault(vaultServer, username, password, authMethod, storePath)
  } catch (err) {
    notify.error(err.message)
  }
}

async function logout() {
  const vaultToken = (await browser.storage.local.get('vaultToken')).vaultToken
  const vaultAddress = (await browser.storage.sync.get('vaultAddress'))
    .vaultAddress

  if (vaultToken && vaultAddress) {
    try {
      await fetch(`${vaultAddress}/v1/auth/token/revoke-self`, {
        method: 'POST',
        headers: {
          'X-Vault-Token': vaultToken,
        },
      })
    } catch (err) {
      console.warn('Failed to revoke token:', err)
    }
  }

  await browser.storage.local.remove('vaultToken')
  document.getElementById('login').style.display = 'block'
  document.getElementById('logout').style.display = 'none'
  document.getElementById('secretList').innerHTML = ''
  notify.clear().info('Logged out successfully')
}

async function tokenGrabberClick() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true })
  for (let tabIndex = 0; tabIndex < tabs.length; tabIndex++) {
    const tab = tabs[tabIndex]
    if (tab.url) {
      browser.tabs.sendMessage(tab.id, {
        message: 'fetch_token',
      })
      break
    }
  }
}

async function webLoginClick() {
  const vaultServer = document.getElementById('serverBox').value
  const storePath = document.getElementById('storeBox').value

  if (!vaultServer) {
    notify.error('Please enter Vault server URL')
    return
  }

  if (!/^https?:\/\/.+/.test(vaultServer)) {
    notify.error('Vault server URL must start with http:// or https://')
    return
  }

  // Save vault address and store path
  await browser.storage.sync.set({
    vaultAddress: vaultServer,
    storePath,
    authMethod: 'web',
  })

  // Open Vault UI in new tab
  const vaultTab = await browser.tabs.create({
    url: `${vaultServer}/ui/vault/auth`,
    active: true,
  })

  notify.info('Please log in to Vault in the new tab. After login, click "Get Token from Vault" button or close the Vault tab to auto-grab the token.')

  let hasCheckedOnce = false
  let lastUrl = vaultTab.url

  // Set up a listener to check when user completes login
  const checkInterval = setInterval(async () => {
    try {
      const tab = await browser.tabs.get(vaultTab.id)
      
      console.log('[WebLogin] Checking tab URL:', tab.url)
      console.log('[WebLogin] Last URL:', lastUrl)
      console.log('[WebLogin] Has checked once:', hasCheckedOnce)
      
      // Skip first check to avoid immediate trigger if already logged in
      if (!hasCheckedOnce) {
        hasCheckedOnce = true
        lastUrl = tab.url
        console.log('[WebLogin] First check skipped, waiting for URL change')
        return
      }

      // Check if URL changed and user is no longer on auth page
      const urlChanged = tab.url !== lastUrl
      const isVaultUrl = tab.url && tab.url.includes(vaultServer)
      const notAuthPage = !tab.url.includes('/auth')
      
      console.log('[WebLogin] URL changed:', urlChanged)
      console.log('[WebLogin] Is Vault URL:', isVaultUrl)
      console.log('[WebLogin] Not auth page:', notAuthPage)
      
      if (urlChanged && isVaultUrl && notAuthPage) {
        console.log('[WebLogin] Conditions met! Grabbing token...')
        clearInterval(checkInterval)
        // Wait a bit for token to be stored in localStorage
        setTimeout(async () => {
          try {
            await browser.tabs.sendMessage(vaultTab.id, {
              message: 'fetch_token',
            })
            notify.success('Token grabbed successfully!')
          } catch (err) {
            console.error('[WebLogin] Failed to grab token:', err)
            notify.warning('Please click "Get Token from Vault" button to complete login.')
          }
        }, 1500)
      }
      
      lastUrl = tab.url
    } catch (err) {
      // Tab was closed
      console.log('[WebLogin] Tab closed or error:', err)
      clearInterval(checkInterval)
      notify.info('Vault tab closed. If you completed login, the token should be available.')
    }
  }, 1000)

  // Stop checking after 5 minutes
  setTimeout(() => {
    clearInterval(checkInterval)
  }, 300000)
}

document.addEventListener('DOMContentLoaded', mainLoaded, false)

browser.runtime.onMessage.addListener(async function (message) {
  switch (message.type) {
    case 'fetch_token': {
      const vaultServer = document.getElementById('serverBox')
      const Path = document.getElementById('storeBox')

      try {
        await browser.storage.sync.set({ storePath: Path.value })
      } catch (err) {
        await browser.storage.local.set({ storePath: Path.value })
      }

      await browser.storage.local.set({ vaultToken: message.token })
      await browser.storage.local.set({ vaultAddress: message.address })
      await browser.storage.sync.set({ vaultAddress: message.address })

      const storePath = (await browser.storage.sync.get('storePath')).storePath
      await querySecrets(
        message.address,
        message.token,
        message.policies,
        storePath
      )
      break
    }
    case 'token_missing':
      notify.error('Failed to find Vault info from current tab')
      break
    default:
      break
  }
})
