(() => {
  const fallbackCopy = (text) => {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    if (!copied) throw new Error('fallback copy failed');
  };

  const copyText = async (text, button, original) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        try {
          await navigator.clipboard.writeText(text);
        } catch (_) {
          fallbackCopy(text);
        }
      } else {
        fallbackCopy(text);
      }
      button.textContent = 'Copied!';
      window.setTimeout(() => { button.textContent = original; }, 1400);
    } catch (error) {
      button.textContent = 'Copy gagal';
      window.setTimeout(() => { button.textContent = original; }, 1400);
    }
  };

  const bindButton = (button, getText, label) => {
    if (button.dataset.copyBound === 'true') return;
    button.dataset.copyBound = 'true';
    button.addEventListener('click', () => copyText(getText(), button, label));
  };

  document.querySelectorAll('[data-copy]').forEach((button) => {
    bindButton(button, () => button.dataset.copy || '', button.textContent.trim() || 'Copy');
  });

  document.querySelectorAll('.sheet-main-url').forEach((code) => {
    const row = code.closest('.sheet-copy-row');
    if (!row) return;
    let button = row.querySelector('.copy-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'copy-button';
      button.textContent = 'Copy URL';
      row.append(button);
    }
    bindButton(button, () => button.dataset.copy || code.textContent.trim(), 'Copy URL');
  });

  document.querySelectorAll('.sheet-prompt > .copy-button').forEach((button) => {
    const pre = button.previousElementSibling;
    if (pre && pre.tagName === 'PRE') {
      bindButton(button, () => pre.textContent.trim(), button.textContent.trim() || 'Copy prompt');
    }
  });

  document.querySelectorAll('.sheet-prompt pre').forEach((pre) => {
    if (!pre.parentElement.querySelector(':scope > .copy-button')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'copy-button';
      button.textContent = 'Copy prompt';
      pre.insertAdjacentElement('afterend', button);
      bindButton(button, () => pre.textContent.trim(), 'Copy prompt');
    }
  });
})();
