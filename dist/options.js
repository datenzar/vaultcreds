/* global browser chrome Notify storePathComponents getVaultToken setVaultToken clearVaultToken */

const notify = new Notify(document.querySelector('#notify'))

async function mainLoaded() {
  const vaultServer = document.getElementById('serverBox')
  const login = document.getElementById('loginBox')
  const auth = document.getElementById('authMount')
  const store = document.getElementById('storeBox')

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

    // Встановити активну кнопку
    document.querySelectorAll('.auth-btn').forEach((btn) => {
      if (btn.dataset.value === authMethod) {
        btn.classList.add('active')
      } else {
        btn.classList.remove('active')
      }
    })
  }
  const storePath = (await browser.storage.sync.get('storePath')).storePath
  if (storePath) {
    store.value = storePath
    store.parentNode.classList.add('is-dirty')
  }
  const vaultToken = await getVaultToken()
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
    usernameLabel.style.display = 'none'
    passwordLabel.style.display = 'none'
    authButton.style.display = 'none'
    tokenGrabber.style.display = 'none'
    webLoginButton.style.display = 'inline-block'
  } else {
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

  authButtons[0].classList.add('active')

  authButtons.forEach((btn) => {
    btn.addEventListener('click', function () {
      authButtons.forEach((b) => b.classList.remove('active'))
      this.classList.add('active')
      authInput.value = this.dataset.value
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

  const allSecrets = fetchList.ok
    ? (await fetchList.json()).data.keys
    : (await browser.storage.sync.get('secrets')).secrets || []

  const availableSecrets = []
  for (const secret of allSecrets) {
    const check = await fetch(
      `${vaultServerAddress}/v1/${storeComponents.root}/metadata/${storeComponents.subPath}/${secret}`,
      {
        method: 'LIST',
        headers: {
          'X-Vault-Token': vaultToken,
          'Content-Type': 'application/json',
        },
      }
    )
    if (check.ok) {
      availableSecrets.push(secret)
    }
  }

  let activeSecrets = (await browser.storage.sync.get('secrets')).secrets || []
  activeSecrets = activeSecrets.filter((x) => availableSecrets.includes(x))
  await browser.storage.sync.set({ secrets: activeSecrets })
  await displaySecrets(availableSecrets, activeSecrets)
}

async function logout() {
  document.getElementById('login').style.display = 'block'
  document.getElementById('logout').style.display = 'none'
  document.getElementById('secretList').innerHTML = ''

  await chrome.action.setBadgeText({ text: '●' })
  await chrome.action.setBadgeBackgroundColor({ color: '#e9003a' })

  const vaultServerAddress = (await browser.storage.sync.get('vaultAddress'))
    .vaultAddress
  const vaultToken = await getVaultToken()
  let revokeError = null
  if (vaultToken) {
    try {
      const response = await fetch(
        `${vaultServerAddress}/v1/auth/token/revoke-self`,
        {
          method: 'POST',
          headers: {
            'X-Vault-Token': vaultToken,
            'Content-Type': 'application/json',
          },
        }
      )
      if (!response.ok) revokeError = `Vault answered ${response.status}`
    } catch (err) {
      revokeError = err.message
    }
  }

  if (revokeError) {
    notify
      .clear()
      .error(
        `Logged out, but the token was not revoked in Vault: ${revokeError}`
      )
  } else {
    notify.clear().success('logged out', { time: 1000, removeOption: false })
  }
  await clearVaultToken()
}

async function displaySecrets(secrets, activeSecrets) {
  const list = document.getElementById('secretList')

  for (const secret of secrets) {
    const item = document.createElement('li')
    item.classList.add('list__item')

    const label = document.createElement('label')
    label.classList.add('list__item-button-options')
    item.appendChild(label)

    const primaryContent = document.createElement('span')
    primaryContent.classList.add('list__item-text-title')
    label.appendChild(primaryContent)
    primaryContent.innerText = secret

    const secondaryContent = document.createElement('span')
    secondaryContent.classList.add('list__item-text-body')
    secondaryContent.innerText = 'Active '
    label.appendChild(secondaryContent)

    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.value = 1
    checkbox.name = secret
    checkbox.checked = activeSecrets.indexOf(secret) > -1
    checkbox.addEventListener('change', (event) =>
      secretChanged({ event, checkbox, item })
    )
    secondaryContent.appendChild(checkbox)

    list.appendChild(item)
  }
}

async function secretChanged({ checkbox, item }) {
  let activeSecrets = (await browser.storage.sync.get('secrets')).secrets
  if (!activeSecrets) {
    activeSecrets = []
  }

  if (checkbox.checked) {
    const vaultServerAddress = (await browser.storage.sync.get('vaultAddress'))
      .vaultAddress
    const vaultToken = await getVaultToken()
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

async function authToVault(
  vaultServer,
  username,
  password,
  authMethod,
  storePath
) {
  const apiResponse = await fetch(
    `${vaultServer}/v1/auth/${authMethod}/login/${username}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password: password }),
    }
  )
  if (!apiResponse.ok) {
    notify.error(`
      There was an error while calling<br>
      ${vaultServer}/v1/auth/${authMethod}/login/${username}<br>
      Please check if your username, password and authentication method are correct.
    `)
    return
  }
  const authInfo = (await apiResponse.json()).auth
  const token = authInfo.client_token
  // Password login: keep the token for the browser session only
  await setVaultToken(token, { persistent: false })
  await querySecrets(vaultServer, token, authInfo.policies, storePath)

  browser.runtime.sendMessage({ type: 'auto_renew_token' })

  if (authInfo.lease_duration < 86400) {
    await fetch(`${vaultServer}/v1/auth/token/renew-self`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Vault-Token': token,
      },
      body: JSON.stringify({ increment: '24h' }),
    })
  }
}

async function authButtonClick() {
  const vaultServer = document.getElementById('serverBox')
  const login = document.getElementById('loginBox')
  const authMount = document.getElementById('authMount')
  const pass = document.getElementById('passBox')
  const storePath = document.getElementById('storeBox')

  if (
    vaultServer.value.length > 0 &&
    login.value.length > 0 &&
    pass.value.length > 0
  ) {
    if (storePath.value.length > 0 && storePath.value[0] === '/') {
      storePath.value = storePath.value.substring(1)
    }

    await browser.storage.sync.set({ vaultAddress: vaultServer.value })
    await browser.storage.sync.set({ username: login.value })
    await browser.storage.sync.set({ authMethod: authMount.value })
    await browser.storage.sync.set({ storePath: storePath.value })
    try {
      await authToVault(
        vaultServer.value,
        login.value,
        pass.value,
        authMount.value,
        storePath.value
      )
    } catch (err) {
      notify.clear().error(err.message)
    }
  } else {
    notify.error('Bad input, must fill in all 3 fields.')
  }
}

async function tokenGrabberClick() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true })
  for (let tabIndex = 0; tabIndex < tabs.length; tabIndex++) {
    const tab = tabs[tabIndex]
    if (tab.url) {
      browser.tabs.sendMessage(tab.id, { message: 'fetch_token' })
      break
    }
  }
}

async function webLoginClick() {
  const vaultServer = document.getElementById('serverBox').value.trim()
  const storePath = document.getElementById('storeBox').value.trim()

  if (!vaultServer) {
    notify.error('Please enter Vault server URL')
    return
  }

  if (!/^https?:\/\/.+/.test(vaultServer)) {
    notify.error('Vault server URL must start with http:// or https://')
    return
  }

  await browser.storage.sync.set({
    storePath,
    authMethod: 'web',
  })

  await browser.runtime.sendMessage({
    type: 'start_web_login',
    vaultServer,
  })

  notify.info('Vault login page opened. Complete login in new tab.', {
    removeOption: false,
  })
}

document.addEventListener('DOMContentLoaded', mainLoaded, false)

browser.runtime.onMessage.addListener(async function (message) {
  switch (message.type) {
    case 'fetch_token': {
      const Path = document.getElementById('storeBox')

      try {
        await browser.storage.sync.set({ storePath: Path.value })
      } catch {
        await browser.storage.local.set({ storePath: Path.value })
      }

      // Web login / token grabber: the token comes from the user's own Vault session
      await setVaultToken(message.token, { persistent: true })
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
