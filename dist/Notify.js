/* eslint-disable no-unused-vars */

// Markup that was written by the extension, not taken from a page or from Vault.
// Notify shows every other message as plain text; only a SafeHtml is parsed.
class SafeHtml {
  constructor(markup) {
    this.markup = markup
  }

  toString() {
    return this.markup
  }
}

function escapeHtml(text) {
  return String(text).replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        char
      ]
  )
}

/**
 * Template tag for a message with markup (a link, <br>, <b>): the fixed parts
 * are markup, every value put into it is escaped. A SafeHtml value (a nested
 * html`...`) is kept as it is, an array is joined.
 * @example notify.info(html`Folder <b>${folder}</b> is empty.`)
 * @returns {SafeHtml}
 */
function html(strings, ...values) {
  const part = (value) =>
    value instanceof SafeHtml
      ? value.markup
      : Array.isArray(value)
        ? value.map(part).join('')
        : escapeHtml(value)
  return new SafeHtml(
    strings.reduce(
      (markup, text, index) =>
        markup + text + (index < values.length ? part(values[index]) : ''),
      ''
    )
  )
}

class Notify {
  constructor(node) {
    this.node = node
    this.messages = []
  }

  /**
   * @param {String|SafeHtml} message shown as text; markup only through html`...`
   * @param {Object} options
   * @param {Boolean} [options.removeOption] wether or not to show the ✖
   * @param {Number} [options.time] when declared, notification will disappear after Xms
   * @returns this
   */
  error(message, options) {
    return this.message({ level: 'error', message, ...options })
  }

  /**
   * @param {String|SafeHtml} message shown as text; markup only through html`...`
   * @param {Object} options
   * @param {Boolean} [options.removeOption] wether or not to show the ✖
   * @param {Number} [options.time] when declared, notification will disappear after Xms
   * @returns this
   */
  success(message, options) {
    return this.message({ level: 'success', message, ...options })
  }

  /**
   * @param {String|SafeHtml} message shown as text; markup only through html`...`
   * @param {Object} options
   * @param {Boolean} [options.removeOption] wether or not to show the ✖
   * @param {Number} [options.time] when declared, notification will disappear after Xms
   * @returns this
   */
  info(message, options) {
    return this.message({ level: 'info', message, ...options })
  }

  /**
   * @param {String|SafeHtml} message shown as text; markup only through html`...`
   * @param {Object} options
   * @param {Boolean} [options.removeOption] wether or not to show the ✖
   * @param {Number} [options.time] when declared, notification will disappear after Xms
   * @returns this
   */
  warning(message, options) {
    return this.message({ level: 'warning', message, ...options })
  }

  /**
   * @param {Object} options
   * @param {String|SafeHtml} options.message shown as text; markup only through html`...`
   * @param {String} [options.level] info|warning|error|success
   * @param {Boolean} [options.removeOption] wether or not to show the ✖
   * @param {Number} [options.time] when declared, notification will disappear after Xms
   * @returns this
   */
  message({ level = 'info', message, time, removeOption = true }) {
    const messageNode = document.createElement('div')
    messageNode.classList.add('notify', `notify--${level}`)
    if (message instanceof SafeHtml) messageNode.innerHTML = message.markup
    else messageNode.textContent = message

    this._append(messageNode)

    if (removeOption) this._addRemoveOption(messageNode)
    if (time) setTimeout(() => messageNode.remove(), time)
    return this
  }

  /**
   * clears the node from all messages
   * @returns this
   */
  clear() {
    this.node.innerHTML = ''
    this.messages = []
    return this
  }

  _addRemoveOption(node) {
    const removeNode = document.createElement('button')
    removeNode.innerHTML = '✖'
    removeNode.classList.add('nobutton', 'link', 'notify__button')
    removeNode.addEventListener('click', () => node.remove())
    node.append(removeNode)
  }

  _append(node) {
    this.messages.push(node)
    this.node.append(node)
  }
}
