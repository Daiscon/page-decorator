const {
  Plugin,
  PluginSettingTab,
  Setting,
  Modal,
  Notice,
  TFile,
  TFolder,
  ItemView,
  MarkdownView,
  Platform,
  normalizePath,
  setIcon
} = require('obsidian');

const DEFAULT_SETTINGS = {
  showPageHeader: true,
  showExplorerIcons: true,
  showExplorerColors: true,
  hideProperties: true,
  assetsDir: '_assets',
  iconKey: 'pageIcon',
  coverKey: 'pageCover',
  coverPositionKey: 'pageCoverPosition',
  colorKey: 'pageColor',
  coverHeight: 280,
  mobileCoverHeight: 220,
  pageIconSize: 96,
  pageIconTitleGap: 22,
  noIconTitleTopMargin: 44,
  coverStyle: 'solid',
  showExplorerNoteCounts: true,
  iconLayoutMode: 'top',
  phoneIconLayoutWidth: 760,
  recentColors: [],
  showCoverFiles: false
};

const QUICK_COLORS = [
  { name: 'red', value: '#e03131' },
  { name: 'orange', value: '#f08c00' },
  { name: 'yellow', value: '#f2c94c' },
  { name: 'green', value: '#2f9e44' },
  { name: 'blue', value: '#1971c2' },
  { name: 'purple', value: '#9c36b5' },
  { name: 'pink', value: '#d6336c' },
  { name: 'gray', value: '#868e96' }
];


const STANDARD_COLORS = [
  { name: '深红', value: '#c00000' },
  { name: '红色', value: '#ff0000' },
  { name: '橙色', value: '#ffc000' },
  { name: '黄色', value: '#ffff00' },
  { name: '浅绿', value: '#92d050' },
  { name: '绿色', value: '#00b050' },
  { name: '浅蓝', value: '#00b0f0' },
  { name: '蓝色', value: '#0070c0' },
  { name: '深蓝', value: '#002060' },
  { name: '紫色', value: '#7030a0' }
];

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif']);
const FOLDER_PAGE_VIEW_TYPE = 'npd-folder-page';

const LEGACY_COLOR_MAP = {
  red: '#e03131',
  orange: '#f08c00',
  yellow: '#f2c94c',
  green: '#2f9e44',
  blue: '#1971c2',
  purple: '#9c36b5',
  pink: '#d6336c',
  gray: '#868e96',
  grey: '#868e96'
};



function createEl(tag, options = {}) {
  const el = document.createElement(tag);
  if (options.cls) {
    const classes = Array.isArray(options.cls) ? options.cls : String(options.cls).split(' ');
    el.classList.add(...classes.filter(Boolean));
  }
  if (options.text !== undefined) el.textContent = options.text;
  if (options.attr) {
    for (const [key, value] of Object.entries(options.attr)) {
      el.setAttribute(key, String(value));
    }
  }
  return el;
}

function normalizeCssColor(value) {
  if (!value) return '';
  const raw = String(value).trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (LEGACY_COLOR_MAP[lower]) return LEGACY_COLOR_MAP[lower];
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
  return '';
}

function expandHexColor(value) {
  const normalized = normalizeCssColor(value);
  if (!normalized) return '';
  if (/^#[0-9a-f]{3}$/.test(normalized)) {
    return '#' + normalized.slice(1).split('').map(ch => ch + ch).join('');
  }
  return normalized;
}

function rgbToHex(r, g, b) {
  const toHex = value => Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(value) {
  const hex = expandHexColor(value);
  if (!hex) return null;
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16)
  };
}

function rgbToHsv(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === r) h = 60 * (((g - b) / delta) % 6);
    else if (max === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : delta / max;
  return { h, s, v: max };
}

function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = v - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return {
    r: (r1 + m) * 255,
    g: (g1 + m) * 255,
    b: (b1 + m) * 255
  };
}

function hexToHsv(value) {
  const rgb = hexToRgb(value) || hexToRgb('#1971c2');
  return rgbToHsv(rgb.r, rgb.g, rgb.b);
}

function debounce(fn, wait = 120) {
  let timer = null;
  return function (...args) {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn.apply(this, args), wait);
  };
}

function getFrontmatterValue(app, file, key) {
  if (!(file instanceof TFile)) return undefined;
  const cache = app.metadataCache.getFileCache(file);
  return cache && cache.frontmatter ? cache.frontmatter[key] : undefined;
}

class TextIconModal extends Modal {
  constructor(app, title, currentValue, onSubmit, onClear, onUpload) {
    super(app);
    this.title = title;
    this.currentValue = currentValue || '';
    this.onSubmit = onSubmit;
    this.onClear = onClear;
    this.onUpload = onUpload;
    this.selectedImage = null;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('npd-modal');

    contentEl.appendChild(createEl('h2', { text: this.title }));

    const input = createEl('input', {
      cls: 'npd-text-input',
      attr: {
        type: 'text',
        placeholder: '直接输入或粘贴表情，例如 🚀'
      }
    });
    input.value = this.currentValue;
    contentEl.appendChild(input);

    const hint = createEl('p', {
      cls: 'npd-hint',
      text: '可以直接输入emoji，也可以上传图片作为图标。'
    });
    contentEl.appendChild(hint);

    if (this.onUpload) {
      const uploadRow = createEl('div', { cls: 'npd-icon-upload-row' });
      const uploadInput = createEl('input', {
        attr: { type: 'file', accept: 'image/*' }
      });
      uploadInput.addClass('npd-hidden-file-input');
      const uploadButton = createEl('button', { text: '上传图片图标' });
      const uploadName = createEl('div', { cls: 'npd-selected-file-name', text: '未选择图片' });
      uploadButton.addEventListener('click', () => uploadInput.click());
      uploadInput.addEventListener('change', async () => {
        const file = uploadInput.files && uploadInput.files[0];
        this.selectedImage = file || null;
        uploadName.textContent = file ? file.name : '未选择图片';
      });
      uploadRow.append(uploadButton, uploadInput);
      contentEl.append(uploadRow, uploadName);
    }

    const buttonRow = createEl('div', { cls: 'npd-button-row' });
    const clearButton = createEl('button', { text: '无图标' });
    const cancelButton = createEl('button', { text: '取消' });
    const saveButton = createEl('button', { cls: 'mod-cta', text: '保存' });

    clearButton.addEventListener('click', async () => {
      await this.onClear();
      this.close();
    });
    cancelButton.addEventListener('click', () => this.close());
    saveButton.addEventListener('click', async () => {
      if (this.selectedImage && this.onUpload) {
        await this.onUpload(this.selectedImage);
        this.close();
        return;
      }
      const value = input.value.trim();
      if (!value) {
        await this.onClear();
      } else {
        await this.onSubmit(value);
      }
      this.close();
    });

    buttonRow.append(clearButton, cancelButton, saveButton);
    contentEl.appendChild(buttonRow);

    window.setTimeout(() => input.focus(), 60);
  }
}

class ColorPickerModal extends Modal {
  constructor(app, plugin, title, currentValue, onSubmit, onClear) {
    super(app);
    this.plugin = plugin;
    this.title = title;
    this.currentValue = expandHexColor(currentValue) || '#1971c2';
    this.onSubmit = onSubmit;
    this.onClear = onClear;
    this.currentHex = this.currentValue;
    this.hsv = hexToHsv(this.currentValue);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('npd-modal');
    contentEl.addClass('npd-color-modal-content');
    if (this.modalEl) this.modalEl.classList.add('npd-color-modal');

    contentEl.appendChild(createEl('h2', { text: this.title }));

    const pickerRow = createEl('div', { cls: 'npd-color-picker-row' });
    const palette = createEl('div', {
      cls: 'npd-color-palette',
      attr: { tabindex: '0', 'aria-label': '颜色色盘' }
    });
    const paletteHandle = createEl('div', { cls: 'npd-color-palette-handle' });
    palette.appendChild(paletteHandle);

    const hueRail = createEl('div', {
      cls: 'npd-color-hue-rail',
      attr: { tabindex: '0', 'aria-label': '色相滑块' }
    });
    const hueHandle = createEl('div', { cls: 'npd-color-hue-handle' });
    hueRail.appendChild(hueHandle);

    pickerRow.append(palette, hueRail);
    contentEl.appendChild(pickerRow);

    const previewRow = createEl('div', { cls: 'npd-color-value-row' });
    const preview = createEl('div', { cls: 'npd-color-current-preview' });
    const hexInput = createEl('input', {
      cls: 'npd-text-input npd-hex-input',
      attr: {
        type: 'text',
        spellcheck: 'false',
        placeholder: '#RRGGBB'
      }
    });
    previewRow.append(preview, hexInput);

    const standardTitle = createEl('div', { cls: 'npd-section-title', text: '标准' });
    contentEl.appendChild(standardTitle);
    const standardGrid = createEl('div', { cls: 'npd-standard-color-grid' });
    contentEl.appendChild(standardGrid);

    const recentTitle = createEl('div', { cls: 'npd-section-title', text: '最近' });
    contentEl.appendChild(recentTitle);
    const recentGrid = createEl('div', { cls: 'npd-standard-color-grid npd-recent-color-grid' });
    contentEl.appendChild(recentGrid);

    const setFromHex = value => {
      const normalized = expandHexColor(value);
      if (!normalized) return false;
      this.currentHex = normalized;
      this.hsv = hexToHsv(normalized);
      syncUi();
      return true;
    };

    const setFromHsv = nextHsv => {
      this.hsv = {
        h: Math.max(0, Math.min(360, Number(nextHsv.h))),
        s: Math.max(0, Math.min(1, Number(nextHsv.s))),
        v: Math.max(0, Math.min(1, Number(nextHsv.v)))
      };
      const rgb = hsvToRgb(this.hsv.h, this.hsv.s, this.hsv.v);
      this.currentHex = rgbToHex(rgb.r, rgb.g, rgb.b);
      syncUi();
    };

    const syncUi = () => {
      palette.style.setProperty('--npd-hue', String(Math.round(this.hsv.h)));
      paletteHandle.style.left = `${this.hsv.s * 100}%`;
      paletteHandle.style.top = `${(1 - this.hsv.v) * 100}%`;
      hueHandle.style.top = `${(this.hsv.h / 360) * 100}%`;
      preview.style.setProperty('--npd-selected-color', this.currentHex);
      if (document.activeElement !== hexInput) hexInput.value = this.currentHex;
      for (const button of standardGrid.querySelectorAll('.npd-color-swatch')) {
        button.classList.toggle('is-selected', button.getAttribute('data-color') === this.currentHex);
      }
      for (const button of recentGrid.querySelectorAll('.npd-color-swatch')) {
        button.classList.toggle('is-selected', button.getAttribute('data-color') === this.currentHex);
      }
    };

    const dragPalette = event => {
      const rect = palette.getBoundingClientRect();
      const clientX = event.clientX !== undefined ? event.clientX : (event.touches && event.touches[0] ? event.touches[0].clientX : 0);
      const clientY = event.clientY !== undefined ? event.clientY : (event.touches && event.touches[0] ? event.touches[0].clientY : 0);
      const s = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const v = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      setFromHsv({ h: this.hsv.h, s, v });
    };

    const dragHue = event => {
      const rect = hueRail.getBoundingClientRect();
      const clientY = event.clientY !== undefined ? event.clientY : (event.touches && event.touches[0] ? event.touches[0].clientY : 0);
      const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      setFromHsv({ h: ratio * 360, s: this.hsv.s, v: this.hsv.v });
    };

    const startDrag = (event, onMove) => {
      event.preventDefault();
      onMove(event);
      const move = moveEvent => {
        moveEvent.preventDefault();
        onMove(moveEvent);
      };
      const end = () => {
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', end, true);
        window.removeEventListener('pointercancel', end, true);
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', end, true);
      window.addEventListener('pointercancel', end, true);
    };

    palette.addEventListener('pointerdown', event => startDrag(event, dragPalette));
    hueRail.addEventListener('pointerdown', event => startDrag(event, dragHue));

    palette.addEventListener('keydown', event => {
      const step = event.shiftKey ? 0.1 : 0.02;
      if (event.key === 'ArrowLeft') setFromHsv({ h: this.hsv.h, s: this.hsv.s - step, v: this.hsv.v });
      else if (event.key === 'ArrowRight') setFromHsv({ h: this.hsv.h, s: this.hsv.s + step, v: this.hsv.v });
      else if (event.key === 'ArrowUp') setFromHsv({ h: this.hsv.h, s: this.hsv.s, v: this.hsv.v + step });
      else if (event.key === 'ArrowDown') setFromHsv({ h: this.hsv.h, s: this.hsv.s, v: this.hsv.v - step });
      else return;
      event.preventDefault();
    });

    hueRail.addEventListener('keydown', event => {
      const step = event.shiftKey ? 20 : 5;
      if (event.key === 'ArrowUp') setFromHsv({ h: this.hsv.h - step, s: this.hsv.s, v: this.hsv.v });
      else if (event.key === 'ArrowDown') setFromHsv({ h: this.hsv.h + step, s: this.hsv.s, v: this.hsv.v });
      else return;
      event.preventDefault();
    });

    const createColorButton = item => {
      const color = typeof item === 'string' ? item : item && item.value;
      const name = typeof item === 'string' ? item : item && item.name;
      const normalized = expandHexColor(color);
      const button = createEl('button', { cls: 'npd-color-swatch' });
      button.setAttribute('type', 'button');
      button.setAttribute('data-color', normalized);
      button.setAttribute('aria-label', name ? `${name} ${normalized}` : normalized);
      button.setAttribute('title', name ? `${name} ${normalized}` : normalized);
      button.style.setProperty('--npd-chip-color', normalized);
      button.addEventListener('click', () => setFromHex(normalized));
      return button;
    };

    const createEmptyColorSlot = () => {
      const slot = createEl('span', { cls: 'npd-color-swatch npd-color-swatch-empty' });
      slot.setAttribute('aria-hidden', 'true');
      return slot;
    };

    for (const color of STANDARD_COLORS.slice(0, 10)) {
      standardGrid.appendChild(createColorButton(color));
    }

    const recentColors = Array.isArray(this.plugin.settings.recentColors)
      ? this.plugin.settings.recentColors.map(expandHexColor).filter(Boolean)
      : [];
    const visibleRecentColors = recentColors.slice(0, 10);
    for (const color of visibleRecentColors) {
      recentGrid.appendChild(createColorButton(color));
    }
    for (let i = visibleRecentColors.length; i < 10; i += 1) {
      recentGrid.appendChild(createEmptyColorSlot());
    }

    const inputTitle = createEl('div', { cls: 'npd-section-title', text: '输入 #RRGGBB' });
    contentEl.appendChild(inputTitle);
    contentEl.appendChild(previewRow);

    hexInput.addEventListener('input', () => {
      const raw = hexInput.value.trim();
      if (/^#[0-9a-fA-F]{3}$/.test(raw) || /^#[0-9a-fA-F]{6}$/.test(raw)) {
        setFromHex(raw);
      }
    });

    hexInput.addEventListener('blur', () => {
      const normalized = expandHexColor(hexInput.value);
      if (normalized) {
        setFromHex(normalized);
      } else {
        hexInput.value = this.currentHex;
      }
    });

    const buttonRow = createEl('div', { cls: 'npd-button-row' });
    const clearButton = createEl('button', { text: '无颜色' });
    const cancelButton = createEl('button', { text: '取消' });
    const saveButton = createEl('button', { cls: 'mod-cta', text: '保存' });

    clearButton.addEventListener('click', async () => {
      await this.onClear();
      this.close();
    });
    cancelButton.addEventListener('click', () => this.close());
    saveButton.addEventListener('click', async () => {
      const normalized = expandHexColor(hexInput.value || this.currentHex);
      if (!normalized) {
        new Notice('颜色格式应为 #RRGGBB');
        return;
      }
      await this.onSubmit(normalized);
      this.close();
    });

    buttonRow.append(clearButton, cancelButton, saveButton);
    contentEl.appendChild(buttonRow);

    hexInput.value = this.currentHex;
    syncUi();
  }
}


class VaultImagePickerModal extends Modal {
  constructor(app, plugin, onChoose) {
    super(app);
    this.plugin = plugin;
    this.onChoose = onChoose;
    this.images = [];
    this.query = '';
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('npd-modal');
    contentEl.addClass('npd-vault-image-modal-content');
    if (this.modalEl) this.modalEl.classList.add('npd-vault-image-modal');

    contentEl.appendChild(createEl('h2', { text: '选择已有图片' }));

    const searchInput = createEl('input', {
      cls: 'npd-text-input',
      attr: {
        type: 'text',
        placeholder: '搜索图片名称或路径'
      }
    });
    contentEl.appendChild(searchInput);

    const listEl = createEl('div', { cls: 'npd-vault-image-list' });
    contentEl.appendChild(listEl);

    this.images = this.plugin.getVaultImageFiles();

    const render = () => {
      listEl.empty();
      const query = String(searchInput.value || '').trim().toLowerCase();
      const items = this.images
        .filter(file => {
          if (!query) return true;
          return String(file.path || '').toLowerCase().includes(query) || String(file.basename || '').toLowerCase().includes(query);
        })
        .slice(0, 200);

      if (!items.length) {
        listEl.appendChild(createEl('div', { cls: 'npd-vault-image-empty', text: '没有找到图片。' }));
        return;
      }

      for (const file of items) {
        const item = createEl('button', { cls: 'npd-vault-image-item' });
        item.setAttribute('type', 'button');

        const thumb = createEl('img', { cls: 'npd-vault-image-thumb', attr: { alt: file.basename || 'image' } });
        thumb.src = this.app.vault.getResourcePath(file);

        const textWrap = createEl('div', { cls: 'npd-vault-image-text' });
        textWrap.appendChild(createEl('div', { cls: 'npd-vault-image-name', text: file.basename || file.name || '图片' }));
        textWrap.appendChild(createEl('div', { cls: 'npd-vault-image-path', text: file.path || '' }));

        item.append(thumb, textWrap);
        item.addEventListener('click', async () => {
          await this.onChoose(file);
          this.close();
        });
        listEl.appendChild(item);
      }
    };

    searchInput.addEventListener('input', render);
    render();
    window.setTimeout(() => searchInput.focus(), 60);
  }
}

class CoverModal extends Modal {
  constructor(app, plugin, file) {
    super(app);
    this.plugin = plugin;
    this.file = file;
    this.selectedImage = null;
    this.selectedVaultImage = null;
    this.selectedObjectUrl = null;
    this.previewPosition = 50;
    this.previewCleanup = null;
  }

  onClose() {
    if (this.previewCleanup) {
      this.previewCleanup();
      this.previewCleanup = null;
    }
    if (this.selectedObjectUrl) {
      URL.revokeObjectURL(this.selectedObjectUrl);
      this.selectedObjectUrl = null;
    }
    this.contentEl.empty();
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('npd-modal');
    contentEl.addClass('npd-cover-modal-content');
    if (this.modalEl) this.modalEl.classList.add('npd-cover-modal');

    contentEl.appendChild(createEl('h2', { text: '设置封面' }));

    const input = createEl('input', {
      attr: {
        type: 'file',
        accept: 'image/*'
      }
    });
    input.addClass('npd-hidden-file-input');

    const fileName = createEl('div', { cls: 'npd-selected-file-name', text: '未选择图片' });
    const chooseButton = createEl('button', { text: '选择本地或相册图片' });
    chooseButton.addEventListener('click', () => input.click());

    const previewWrap = createEl('div', { cls: 'npd-cover-preview-wrap' });

    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      this.selectedImage = file || null;
      this.selectedVaultImage = null;
      this.previewPosition = 50;
      fileName.textContent = file ? file.name : '未选择图片';
      await this.renderSelectedCoverPreview(file, previewWrap);
    });

    const chooseExistingButton = createEl('button', { text: '选择已有图片' });
    chooseExistingButton.addEventListener('click', () => {
      new VaultImagePickerModal(this.app, this.plugin, async imageFile => {
        this.selectedImage = null;
        this.selectedVaultImage = imageFile;
        this.previewPosition = 50;
        fileName.textContent = imageFile ? imageFile.path : '未选择图片';
        await this.renderSelectedCoverPreview(imageFile, previewWrap);
      }).open();
    });

    const chooseRow = createEl('div', { cls: 'npd-cover-source-row' });
    chooseRow.append(chooseButton, chooseExistingButton);

    const hint = createEl('p', {
      cls: 'npd-hint',
      text: '选择图片后可直接拖动预览区域调整封面位置，最后点击保存。'
    });

    contentEl.append(chooseRow, input, fileName, hint, previewWrap);

    const buttonRow = createEl('div', { cls: 'npd-button-row' });
    const clearButton = createEl('button', { text: '无封面' });
    const cancelButton = createEl('button', { text: '取消' });
    const saveButton = createEl('button', { cls: 'mod-cta', text: '保存' });

    clearButton.addEventListener('click', async () => {
      await this.plugin.clearCover(this.file);
      this.close();
    });
    cancelButton.addEventListener('click', () => this.close());
    saveButton.addEventListener('click', async () => {
      if (this.selectedVaultImage) {
        await this.plugin.setCoverFromVaultFile(this.file, this.selectedVaultImage, Math.round(this.previewPosition));
        this.close();
        return;
      }
      if (!this.selectedImage) {
        new Notice('请先选择图片，或者选择无封面');
        return;
      }
      await this.plugin.importCoverFile(this.file, this.selectedImage, Math.round(this.previewPosition));
      this.close();
    });

    buttonRow.append(clearButton, cancelButton, saveButton);
    contentEl.appendChild(buttonRow);
  }

  async renderSelectedCoverPreview(imageFile, previewWrap) {
    if (this.previewCleanup) {
      this.previewCleanup();
      this.previewCleanup = null;
    }
    if (this.selectedObjectUrl) {
      URL.revokeObjectURL(this.selectedObjectUrl);
      this.selectedObjectUrl = null;
    }
    previewWrap.empty();

    if (!imageFile) return;
    let imageSrc = '';
    if (imageFile instanceof TFile) {
      if (!this.plugin.isImageFile(imageFile)) {
        new Notice('请选择图片文件');
        return;
      }
      imageSrc = this.app.vault.getResourcePath(imageFile);
    } else {
      if (!imageFile.type || !imageFile.type.startsWith('image/')) {
        new Notice('请选择图片文件');
        return;
      }
      this.selectedObjectUrl = URL.createObjectURL(imageFile);
      imageSrc = this.selectedObjectUrl;
    }

    const title = createEl('div', { cls: 'npd-cover-preview-title', text: '拖动图片调整封面位置' });
    const frame = createEl('div', { cls: 'npd-cover-preview-frame' });
    const img = createEl('img', { attr: { alt: 'cover preview' } });
    const guide = createEl('div', { cls: 'npd-cover-preview-guide', text: '拖动调整' });

    img.src = imageSrc;
    img.style.objectPosition = `50% ${this.previewPosition}%`;
    frame.append(img, guide);
    previewWrap.append(title, frame);

    const applyFrameSize = () => {
      const coverHeight = Math.max(1, Number(this.plugin.settings.coverHeight || 280));
      const pageWidth = Math.max(1, this.getCurrentPageCoverWidth());
      const viewportWidth = Math.max(320, window.innerWidth || 960);
      const maxFrameWidth = Math.max(280, Math.min(540, viewportWidth - 96));
      const frameWidth = Math.round(maxFrameWidth);
      const frameHeight = Math.max(72, Math.round(coverHeight * frameWidth / pageWidth));
      frame.style.width = `${frameWidth}px`;
      frame.style.height = `${frameHeight}px`;
      frame.style.setProperty('--npd-cover-preview-width', `${frameWidth}px`);
      frame.style.setProperty('--npd-cover-preview-height', `${frameHeight}px`);
      if (this.modalEl) {
        this.modalEl.style.removeProperty('--npd-cover-modal-width');
      }
    };

    if (img.complete) applyFrameSize();
    img.addEventListener('load', applyFrameSize, { once: true });

    let dragging = false;
    let startY = 0;
    let startPosition = this.previewPosition;

    const getY = event => {
      if (event.touches && event.touches.length) return event.touches[0].clientY;
      if (event.changedTouches && event.changedTouches.length) return event.changedTouches[0].clientY;
      return event.clientY;
    };

    const applyPosition = value => {
      this.previewPosition = Math.max(0, Math.min(100, value));
      img.style.objectPosition = `50% ${this.previewPosition}%`;
    };

    const onStart = event => {
      dragging = true;
      startY = getY(event);
      startPosition = this.previewPosition;
      frame.classList.add('is-dragging');
      event.preventDefault();
    };

    const onMove = event => {
      if (!dragging) return;
      const height = Math.max(1, frame.clientHeight || 280);
      const delta = ((getY(event) - startY) / height) * 100;
      applyPosition(startPosition - delta);
      event.preventDefault();
    };

    const onEnd = () => {
      dragging = false;
      frame.classList.remove('is-dragging');
    };

    frame.addEventListener('mousedown', onStart, true);
    frame.addEventListener('touchstart', onStart, { capture: true, passive: false });
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('touchmove', onMove, { capture: true, passive: false });
    window.addEventListener('mouseup', onEnd, true);
    window.addEventListener('touchend', onEnd, true);
    window.addEventListener('touchcancel', onEnd, true);

    this.previewCleanup = () => {
      frame.removeEventListener('mousedown', onStart, true);
      frame.removeEventListener('touchstart', onStart, true);
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('touchmove', onMove, true);
      window.removeEventListener('mouseup', onEnd, true);
      window.removeEventListener('touchend', onEnd, true);
      window.removeEventListener('touchcancel', onEnd, true);
    };
  }

  getCurrentPageCoverWidth() {
    const fallback = Math.max(320, Math.min(960, (window.innerWidth || 960) - 56));
    try {
      const leaves = this.app.workspace.getLeavesOfType('markdown');
      for (const leaf of leaves) {
        if (!(leaf.view instanceof MarkdownView)) continue;
        if (!leaf.view.file || leaf.view.file.path !== this.file.path) continue;
        const container = leaf.view.containerEl;
        const viewContent = container && container.querySelector ? container.querySelector('.view-content') : null;
        const rect = viewContent && viewContent.getBoundingClientRect ? viewContent.getBoundingClientRect() : null;
        if (rect && rect.width > 0) return Math.round(rect.width);
      }
    } catch (error) {
      console.warn('Notion Page Decorator: failed to measure cover preview width', error);
    }
    return fallback;
  }
}

class NotionPageDecoratorSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    const plugin = this.plugin;
    containerEl.empty();

    containerEl.createEl('h2', { text: 'Notion Page Decorator' });

    new Setting(containerEl)
      .setName('显示页面顶部封面和图标')
      .addToggle(toggle => toggle
        .setValue(plugin.settings.showPageHeader)
        .onChange(async value => {
          plugin.settings.showPageHeader = value;
          await plugin.saveSettings();
          plugin.renderAllMarkdownViews();
        }));

    new Setting(containerEl)
      .setName('电脑端封面高度')
      .setDesc('单位为px。建议电脑端保持280。')
      .addText(text => text
        .setPlaceholder('280')
        .setValue(String(plugin.settings.coverHeight || 280))
        .onChange(async value => {
          plugin.settings.coverHeight = plugin.normalizeCoverHeight(value, 280);
          await plugin.saveSettings();
          plugin.renderAllMarkdownViews();
        }));

    new Setting(containerEl)
      .setName('移动端封面高度')
      .setDesc('单位为px。建议手机端使用220到240。')
      .addText(text => text
        .setPlaceholder('220')
        .setValue(String(plugin.settings.mobileCoverHeight || 220))
        .onChange(async value => {
          plugin.settings.mobileCoverHeight = plugin.normalizeCoverHeight(value, 220);
          await plugin.saveSettings();
          plugin.renderAllMarkdownViews();
        }));

    new Setting(containerEl)
      .setName('页面图标大小')
      .setDesc('单位为px。控制页面正文区域的自定义图标大小。')
      .addText(text => text
        .setPlaceholder('96')
        .setValue(String(plugin.settings.pageIconSize || 96))
        .onChange(async value => {
          plugin.settings.pageIconSize = plugin.normalizePixelValue(value, 96, 56, 140);
          await plugin.saveSettings();
          plugin.renderAllMarkdownViews();
        }));

    new Setting(containerEl)
      .setName('图标和标题间距')
      .setDesc('单位为px。设置自定义图标与标题之间的距离。')
      .addText(text => text
        .setPlaceholder('22')
        .setValue(String(plugin.settings.pageIconTitleGap || 22))
        .onChange(async value => {
          plugin.settings.pageIconTitleGap = plugin.normalizePixelValue(value, 22, 0, 64);
          await plugin.saveSettings();
          plugin.renderAllMarkdownViews();
        }));

    new Setting(containerEl)
      .setName('无图标时标题上边距')
      .setDesc('单位为px。页面有封面但没有自定义图标时，控制标题与封面的距离。')
      .addText(text => text
        .setPlaceholder('44')
        .setValue(String(plugin.settings.noIconTitleTopMargin || 44))
        .onChange(async value => {
          plugin.settings.noIconTitleTopMargin = plugin.normalizePixelValue(value, 44, 0, 120);
          await plugin.saveSettings();
          plugin.renderAllMarkdownViews();
        }));

    new Setting(containerEl)
      .setName('封面显示样式')
      .setDesc('实心为普通封面，渐变会在封面底部向页面背景过渡。')
      .addDropdown(dropdown => dropdown
        .addOption('solid', '实心')
        .addOption('gradient', '渐变')
        .setValue(plugin.settings.coverStyle || 'solid')
        .onChange(async value => {
          plugin.settings.coverStyle = value === 'gradient' ? 'gradient' : 'solid';
          await plugin.saveSettings();
          plugin.renderAllMarkdownViews();
        }));

    new Setting(containerEl)
      .setName('隐藏笔记属性区域')
      .setDesc('隐藏页面中显示的Properties区域，只保留元数据本身。')
      .addToggle(toggle => toggle
        .setValue(plugin.settings.hideProperties)
        .onChange(async value => {
          plugin.settings.hideProperties = value;
          await plugin.saveSettings();
          plugin.renderAllMarkdownViews();
        }));

    new Setting(containerEl)
      .setName('显示文件目录图标')
      .addToggle(toggle => toggle
        .setValue(plugin.settings.showExplorerIcons)
        .onChange(async value => {
          plugin.settings.showExplorerIcons = value;
          await plugin.saveSettings();
          plugin.decorateExplorer();
        }));

    new Setting(containerEl)
      .setName('显示文件目录颜色')
      .addToggle(toggle => toggle
        .setValue(plugin.settings.showExplorerColors)
        .onChange(async value => {
          plugin.settings.showExplorerColors = value;
          await plugin.saveSettings();
          plugin.decorateExplorer();
        }));

    new Setting(containerEl)
      .setName('显示文件数量')
      .setDesc('在左侧文件目录的文件夹名称旁显示该文件夹下的笔记数量。')
      .addToggle(toggle => toggle
        .setValue(!!plugin.settings.showExplorerNoteCounts)
        .onChange(async value => {
          plugin.settings.showExplorerNoteCounts = value;
          await plugin.saveSettings();
          plugin.decorateExplorer();
        }));

    new Setting(containerEl)
      .setName('显示封面文件')
      .setDesc('开启后，文件目录中会显示插件保存的封面资源目录。关闭后只隐藏显示，不删除文件。')
      .addToggle(toggle => toggle
        .setValue(!!plugin.settings.showCoverFiles)
        .onChange(async value => {
          plugin.settings.showCoverFiles = value;
          await plugin.saveSettings();
          plugin.decorateExplorer();
        }));

    new Setting(containerEl)
      .setName('附件目录')
      .setDesc('封面图片和文件夹索引会保存到该目录。建议保持在vault内部。')
      .addText(text => text
        .setPlaceholder('_assets')
        .setValue(plugin.settings.assetsDir)
        .onChange(async value => {
          plugin.settings.assetsDir = normalizePath(value || '_assets');
          await plugin.saveSettings();
          plugin.decorateExplorer();
        }));

  }
}


class FolderPageView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.folderPath = '';
    this.sortKey = 'name';
    this.sortDir = 'asc';
  }

  getViewType() {
    return FOLDER_PAGE_VIEW_TYPE;
  }

  getDisplayText() {
    const folder = this.folderPath ? this.plugin.app.vault.getAbstractFileByPath(this.folderPath) : null;
    return folder instanceof TFolder ? (folder.path || folder.name || '文件夹页面') : '文件夹页面';
  }

  getIcon() {
    return '';
  }

  async setState(state, result) {
    await super.setState(state, result);
    this.folderPath = state && state.folderPath ? normalizePath(state.folderPath) : '';
    this.sortKey = state && ['name', 'modified'].includes(state.sortKey) ? state.sortKey : (this.sortKey || 'name');
    this.sortDir = state && state.sortDir === 'desc' ? 'desc' : (this.sortDir || 'asc');
    this.render();
  }

  getState() {
    return {
      folderPath: this.folderPath,
      sortKey: this.sortKey || 'name',
      sortDir: this.sortDir || 'asc'
    };
  }

  onOpen() {
    this.render();
  }

  getContentEl() {
    const container = this.containerEl;
    return container && container.children && container.children[1] ? container.children[1] : container;
  }

  updateViewHeaderPath(folder) {
    const pathText = folder instanceof TFolder ? (folder.path || '/') : '文件夹页面';
    const titleEl = this.containerEl && this.containerEl.querySelector ? this.containerEl.querySelector('.view-header-title') : null;
    if (titleEl) {
      titleEl.textContent = pathText;
      titleEl.setAttribute('title', pathText);
    }
  }

  setSort(key) {
    const nextKey = key === 'modified' ? 'modified' : 'name';
    if (this.sortKey === nextKey) {
      this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortKey = nextKey;
      this.sortDir = nextKey === 'modified' ? 'desc' : 'asc';
    }
    this.render();
  }

  getChildModifiedTime(child) {
    if (child instanceof TFolder) {
      const stats = this.plugin.getFolderStats(child);
      return stats && stats.mtime ? stats.mtime : 0;
    }
    if (child instanceof TFile) {
      return child.stat && child.stat.mtime ? child.stat.mtime : 0;
    }
    return 0;
  }

  compareChildren(a, b) {
    const key = this.sortKey || 'name';
    const dir = this.sortDir === 'desc' ? -1 : 1;
    let result = 0;

    if (key === 'modified') {
      result = this.getChildModifiedTime(a) - this.getChildModifiedTime(b);
    } else {
      result = String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN', {
        numeric: true,
        sensitivity: 'base'
      });
    }

    if (result === 0) {
      result = String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN', {
        numeric: true,
        sensitivity: 'base'
      });
    }
    return result * dir;
  }

  createSortableHeader(key, label) {
    const th = createEl('th');
    const active = this.sortKey === key;
    const button = createEl('button', {
      cls: active ? 'npd-folder-sort-button is-active' : 'npd-folder-sort-button',
      text: `${label}${active ? (this.sortDir === 'asc' ? ' ↑' : ' ↓') : ''}`
    });
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      this.setSort(key);
    });
    th.appendChild(button);
    return th;
  }

  render() {
    const contentEl = this.getContentEl();
    if (!contentEl) return;
    if (typeof contentEl.empty === 'function') contentEl.empty();
    else contentEl.innerHTML = '';
    contentEl.addClass('npd-folder-page-view');

    const folder = this.folderPath ? this.plugin.app.vault.getAbstractFileByPath(this.folderPath) : null;
    if (!(folder instanceof TFolder)) {
      this.updateViewHeaderPath(null);
      contentEl.appendChild(createEl('div', { cls: 'npd-folder-page-empty', text: '文件夹不存在或已被移动。' }));
      return;
    }

    this.updateViewHeaderPath(folder);
    const record = this.plugin.getFolderRecord(folder.path);
    const header = createEl('div', { cls: 'npd-folder-page-header' });
    const titleRow = createEl('div', { cls: 'npd-folder-page-title-row' });
    const icon = record.icon ? String(record.icon).trim() : '';
    if (icon) titleRow.appendChild(createEl('span', { cls: 'npd-folder-page-icon', text: icon }));
    titleRow.appendChild(createEl('h1', { text: folder.name || folder.path || '文件夹' }));
    header.appendChild(titleRow);

    const stats = this.plugin.getFolderStats(folder);
    const meta = createEl('div', { cls: 'npd-folder-page-meta' });
    meta.appendChild(createEl('span', { text: `${stats.fileCount}个文件` }));
    meta.appendChild(createEl('span', { text: `${stats.folderCount}个文件夹` }));
    header.appendChild(meta);

    const toolbar = createEl('div', { cls: 'npd-folder-page-toolbar' });
    const refreshButton = createEl('button', { text: '刷新' });
    refreshButton.addEventListener('click', () => this.render());
    toolbar.appendChild(refreshButton);
    header.appendChild(toolbar);
    contentEl.appendChild(header);

    const tableWrap = createEl('div', { cls: 'npd-folder-table-wrap' });
    const table = createEl('table', { cls: 'npd-folder-table' });
    const thead = createEl('thead');
    const headRow = createEl('tr');
    headRow.appendChild(this.createSortableHeader('name', '名称'));
    headRow.appendChild(this.createSortableHeader('modified', '修改时间'));
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = createEl('tbody');
    const children = Array.isArray(folder.children) ? folder.children.slice() : [];
    children.sort((a, b) => this.compareChildren(a, b));

    if (!children.length) {
      const row = createEl('tr', { cls: 'npd-folder-empty-row' });
      const cell = createEl('td', { text: '这个文件夹暂无内容。', attr: { colspan: '2' } });
      row.appendChild(cell);
      tbody.appendChild(row);
    }

    for (const child of children) {
      const isFolder = child instanceof TFolder;
      const childStats = isFolder ? this.plugin.getFolderStats(child) : null;
      const row = createEl('tr', { cls: isFolder ? 'npd-folder-row is-folder' : 'npd-folder-row is-file' });
      row.setAttribute('data-path', child.path || '');

      const nameCell = createEl('td', { cls: 'npd-folder-name-cell' });
      let childIcon = '';
      if (isFolder) {
        const folderRecord = this.plugin.getFolderRecord(child.path);
        childIcon = folderRecord.icon ? String(folderRecord.icon).trim() : this.plugin.getDefaultExplorerIcon(child);
      } else if (child instanceof TFile) {
        const fileMeta = this.plugin.getFileMeta(child);
        childIcon = fileMeta.icon ? String(fileMeta.icon).trim() : this.plugin.getDefaultExplorerIcon(child);
      }
      if (childIcon) {
        nameCell.appendChild(this.plugin.createIconElement(childIcon, 'npd-folder-row-icon'));
      }
      nameCell.appendChild(createEl('span', { cls: 'npd-folder-row-name', text: child.name || child.basename || child.path }));
      row.appendChild(nameCell);

      const modified = isFolder ? childStats.mtime : (child.stat && child.stat.mtime ? child.stat.mtime : 0);
      row.appendChild(createEl('td', { text: modified ? this.plugin.formatModifiedTime(modified) : '' }));

      row.addEventListener('click', async event => {
        event.preventDefault();
        if (isFolder) {
          await this.plugin.openFolderPage(child.path);
        } else if (child instanceof TFile) {
          await this.plugin.openFileFromFolderPage(child, this.folderPath);
        }
      });

      tbody.appendChild(row);
    }

    table.appendChild(tbody);
    tableWrap.appendChild(table);
    contentEl.appendChild(tableWrap);
  }
}

module.exports = class NotionPageDecoratorPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());

    // 页面元数据字段固定，避免多端或历史设置导致字段不一致。
    this.settings.iconKey = DEFAULT_SETTINGS.iconKey;
    this.settings.coverKey = DEFAULT_SETTINGS.coverKey;
    this.settings.coverPositionKey = DEFAULT_SETTINGS.coverPositionKey;
    this.settings.colorKey = DEFAULT_SETTINGS.colorKey;

    if (typeof this.settings.showCoverFiles !== 'boolean') this.settings.showCoverFiles = false;
    if (typeof this.settings.showExplorerNoteCounts !== 'boolean') this.settings.showExplorerNoteCounts = true;
    if (!['solid', 'gradient'].includes(this.settings.coverStyle)) this.settings.coverStyle = 'solid';

    // 封面高度分别支持电脑端和移动端设置。
    this.settings.coverHeight = this.normalizeCoverHeight(this.settings.coverHeight, 280);
    this.settings.mobileCoverHeight = this.normalizeCoverHeight(this.settings.mobileCoverHeight, 220);
    this.settings.pageIconSize = this.normalizePixelValue(this.settings.pageIconSize, 96, 56, 140);
    this.settings.pageIconTitleGap = this.normalizePixelValue(this.settings.pageIconTitleGap, 22, 0, 64);
    this.settings.noIconTitleTopMargin = this.normalizePixelValue(this.settings.noIconTitleTopMargin, 44, 0, 120);
    // 页面图标统一显示在标题上方，避免不同设备和窄窗口下的左侧图标丢失。
    this.settings.iconLayoutMode = 'top';

    // v0.4.12默认阈值较小，窄窗口PC可能仍然隐藏标题左侧图标。
    // 旧配置为560时自动迁移到760，用户后续手动调整的值会保留。
    const savedLayoutWidth = Number(this.settings.phoneIconLayoutWidth);
    if (Number.isNaN(savedLayoutWidth) || savedLayoutWidth < 700) {
      this.settings.phoneIconLayoutWidth = 760;
    }

    if (typeof this.settings.hideProperties !== 'boolean') this.settings.hideProperties = true;
    if (!Array.isArray(this.settings.recentColors)) this.settings.recentColors = DEFAULT_SETTINGS.recentColors.slice();
    this.folderIndex = { folders: {} };
    this.coverRepositionCleanup = null;
    this.knownCoverCleanupStarted = false;
    this.pageResizeObserver = null;
    this.pageResizeObserverTargets = new WeakSet();
    this.pageResizeMutationObserver = null;
    this.coverFlowSyncRaf = null;
    this.decorateExplorerDebounced = debounce(() => this.decorateExplorer(), 120);
    this.decorateTabHeadersDebounced = debounce(() => this.decorateTabHeaders(), 120);
    this.renderAllMarkdownViewsDebounced = debounce(() => this.renderAllMarkdownViews(), 120);
    this.refreshFolderPageViewsDebounced = debounce(() => this.refreshFolderPageViews(), 120);

    await this.migrateDefaultAssetsDir();
    await this.loadFolderIndex();

    this.addSettingTab(new NotionPageDecoratorSettingTab(this.app, this));
    this.registerView(FOLDER_PAGE_VIEW_TYPE, leaf => new FolderPageView(leaf, this));
    this.registerCommands();
    this.registerMenus();
    this.registerEvents();
    this.registerDomEvent(document, 'dblclick', event => this.handleExplorerFolderDoubleClick(event), true);
    this.registerDomEvent(window, 'resize', () => this.scheduleCoverFlowSync());

    this.app.workspace.onLayoutReady(() => {
      this.renderAllMarkdownViews();
      this.decorateExplorer();
      this.decorateTabHeaders();
      this.cleanupKnownDuplicateCovers();
      this.startExplorerObserver();
      this.startPageResizeObserver();
      this.scheduleCoverFlowSync();
    });
  }

  onunload() {
    if (this.coverRepositionCleanup) this.coverRepositionCleanup();
    this.stopPageResizeObserver();
    this.removeInjectedPageElements();
    this.removeExplorerDecorations();
    this.removeTabHeaderDecorations();
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  normalizeCoverHeight(value, fallback) {
    const height = Number(value);
    if (Number.isNaN(height)) return fallback;
    return Math.max(120, Math.min(520, Math.round(height)));
  }

  normalizePixelValue(value, fallback, min, max) {
    const number = Number(value);
    if (Number.isNaN(number)) return fallback;
    return Math.max(min, Math.min(max, Math.round(number)));
  }

  getCurrentCoverHeight() {
    return Platform.isMobileApp
      ? this.normalizeCoverHeight(this.settings.mobileCoverHeight, 220)
      : this.normalizeCoverHeight(this.settings.coverHeight, 280);
  }

  get indexPath() {
    return normalizePath(`${this.settings.assetsDir}/page-decorator-index.json`);
  }

  async migrateDefaultAssetsDir() {
    const nextDir = '_assets';
    const legacyDirs = ['assets', '_notion-assets'];
    const currentDir = normalizePath(this.settings.assetsDir || '');
    if (currentDir === nextDir) return;

    const candidates = [];
    if (currentDir && currentDir !== nextDir) candidates.push(currentDir);
    for (const dir of legacyDirs) {
      if (!candidates.includes(dir)) candidates.push(dir);
    }

    const nextFolder = this.app.vault.getAbstractFileByPath(nextDir);
    let movedFromDir = null;

    if (!(nextFolder instanceof TFolder)) {
      for (const candidate of candidates) {
        const legacyFolder = this.app.vault.getAbstractFileByPath(candidate);
        if (legacyFolder instanceof TFolder) {
          try {
            await this.app.vault.rename(legacyFolder, nextDir);
            movedFromDir = candidate;
            break;
          } catch (error) {
            console.warn('Notion Page Decorator: failed to rename assets directory', error);
          }
        }
      }
    }

    this.settings.assetsDir = nextDir;
    await this.saveSettings();

    if (movedFromDir) {
      await this.rewriteCoverFrontmatterPath(movedFromDir, nextDir);
    }
  }

  async rewriteCoverFrontmatterPath(fromDir, toDir) {
    const fromPrefix = `${normalizePath(fromDir)}/`;
    const toBase = normalizePath(toDir);
    const files = this.app.vault.getMarkdownFiles ? this.app.vault.getMarkdownFiles() : [];

    for (const file of files) {
      try {
        const currentCover = getFrontmatterValue(this.app, file, this.settings.coverKey);
        if (typeof currentCover !== 'string') continue;
        const normalizedCover = normalizePath(currentCover);
        if (!normalizedCover.startsWith(fromPrefix)) continue;
        const relative = normalizedCover.slice(fromPrefix.length);
        const nextCover = normalizePath(`${toBase}/${relative}`);
        await this.app.fileManager.processFrontMatter(file, fm => {
          if (fm[this.settings.coverKey] === currentCover || normalizePath(String(fm[this.settings.coverKey] || '')) === normalizedCover) {
            fm[this.settings.coverKey] = nextCover;
          }
        });
      } catch (error) {
        console.warn('Notion Page Decorator: failed to rewrite cover path', file && file.path, error);
      }
    }
  }

  registerCommands() {
    this.addCommand({
      id: 'set-current-page-icon',
      name: '设置当前页面图标',
      checkCallback: checking => {
        const file = this.getActiveMarkdownFile();
        if (!file) return false;
        if (!checking) this.openFileIconModal(file);
        return true;
      }
    });

    this.addCommand({
      id: 'set-current-page-cover',
      name: '设置当前页面封面',
      checkCallback: checking => {
        const file = this.getActiveMarkdownFile();
        if (!file) return false;
        if (!checking) this.openCoverModal(file);
        return true;
      }
    });

    this.addCommand({
      id: 'adjust-current-page-cover-position',
      name: '调整当前页面封面位置',
      checkCallback: checking => {
        const file = this.getActiveMarkdownFile();
        if (!file) return false;
        if (!checking) this.beginCoverRepositionForFile(file);
        return true;
      }
    });

    this.addCommand({
      id: 'set-current-page-color',
      name: '设置当前页面颜色',
      checkCallback: checking => {
        const file = this.getActiveMarkdownFile();
        if (!file) return false;
        if (!checking) this.openFileColorModal(file);
        return true;
      }
    });

    this.addCommand({
      id: 'open-current-folder-page',
      name: '打开当前文件所在文件夹总览',
      checkCallback: checking => {
        const file = this.getActiveMarkdownFile();
        if (!file || !file.parent) return false;
        if (!checking) this.openFolderPage(file.parent.path);
        return true;
      }
    });
  }

  registerMenus() {
    this.registerEvent(this.app.workspace.on('file-menu', (menu, abstractFile) => {
      if (abstractFile instanceof TFile && abstractFile.extension === 'md') {
        menu.addItem(item => item
          .setTitle('设置图标')
          .setIcon('smile')
          .onClick(() => this.openFileIconModal(abstractFile)));

        menu.addItem(item => item
          .setTitle('设置封面')
          .setIcon('image')
          .onClick(() => this.openCoverModal(abstractFile)));

        menu.addItem(item => item
          .setTitle('设置颜色')
          .setIcon('palette')
          .onClick(() => this.openFileColorModal(abstractFile)));
      }

      if (abstractFile instanceof TFolder) {
        menu.addItem(item => item
          .setTitle('文件夹总览')
          .setIcon('folder-open')
          .onClick(() => this.openFolderPage(abstractFile.path)));

        menu.addItem(item => item
          .setTitle('设置图标')
          .setIcon('smile')
          .onClick(() => this.openFolderIconModal(abstractFile)));

        menu.addItem(item => item
          .setTitle('设置颜色')
          .setIcon('palette')
          .onClick(() => this.openFolderColorModal(abstractFile)));
      }
    }));
  }

  registerEvents() {
    this.registerEvent(this.app.workspace.on('file-open', () => {
      this.renderAllMarkdownViewsDebounced();
      this.decorateExplorerDebounced();
      this.decorateTabHeadersDebounced();
    }));

    this.registerEvent(this.app.workspace.on('layout-change', () => {
      this.scheduleCoverFlowSync();
      this.decorateExplorerDebounced();
      this.decorateTabHeadersDebounced();
    }));

    this.registerEvent(this.app.metadataCache.on('changed', file => {
      if (file instanceof TFile) {
        this.renderAllMarkdownViewsDebounced();
        this.decorateExplorerDebounced();
        this.decorateTabHeadersDebounced();
      }
    }));

    this.registerEvent(this.app.vault.on('create', () => {
      this.decorateExplorerDebounced();
      this.refreshFolderPageViewsDebounced && this.refreshFolderPageViewsDebounced();
    }));

    this.registerEvent(this.app.vault.on('modify', () => {
      this.refreshFolderPageViewsDebounced && this.refreshFolderPageViewsDebounced();
    }));

    this.registerEvent(this.app.vault.on('rename', async (abstractFile, oldPath) => {
      try {
        await this.syncCoversForRenamedAbstractFile(abstractFile, oldPath);
      } catch (error) {
        console.warn('Notion Page Decorator: failed to sync cover after rename', error);
      }
      this.renderAllMarkdownViewsDebounced();
      this.decorateExplorerDebounced();
      this.decorateTabHeadersDebounced();
      this.refreshFolderPageViewsDebounced && this.refreshFolderPageViewsDebounced();
    }));

    this.registerEvent(this.app.vault.on('delete', () => {
      this.renderAllMarkdownViewsDebounced();
      this.decorateExplorerDebounced();
      this.decorateTabHeadersDebounced();
      this.refreshFolderPageViewsDebounced && this.refreshFolderPageViewsDebounced();
    }));
  }

  startExplorerObserver() {
    const target = document.body;
    if (!target) return;
    const observer = new MutationObserver(() => this.decorateExplorerDebounced());
    observer.observe(target, { childList: true, subtree: true });
    this.register(() => observer.disconnect());
  }

  getActiveMarkdownFile() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return view && view.file instanceof TFile ? view.file : null;
  }

  async openFolderPage(folderPath) {
    const normalized = normalizePath(folderPath || '');
    const folder = this.app.vault.getAbstractFileByPath(normalized);
    if (!(folder instanceof TFolder)) {
      new Notice('文件夹不存在');
      return;
    }

    const existingLeaves = this.app.workspace.getLeavesOfType(FOLDER_PAGE_VIEW_TYPE);
    for (const leaf of existingLeaves) {
      if (leaf.view instanceof FolderPageView && leaf.view.folderPath === normalized) {
        this.activateLeafNormally(leaf);
        this.app.workspace.revealLeaf(leaf);
        leaf.view.render();
        window.setTimeout(() => this.decorateTabHeaders(), 80);
        return;
      }
    }

    const leaf = this.app.workspace.getLeaf(true);
    await leaf.setViewState({
      type: FOLDER_PAGE_VIEW_TYPE,
      state: { folderPath: normalized },
      active: true
    });
    this.app.workspace.revealLeaf(leaf);
    window.setTimeout(() => this.decorateTabHeaders(), 80);
  }

  activateLeafNormally(leaf) {
    if (!leaf) return;
    try {
      if (typeof this.app.workspace.setActiveLeaf === 'function') {
        this.app.workspace.setActiveLeaf(leaf, { focus: true });
      } else {
        this.app.workspace.revealLeaf(leaf);
      }
    } catch (error) {
      this.app.workspace.revealLeaf(leaf);
    }
  }

  normalizeTabHeaderState(leaf) {
    const tabHeaderEl = this.getLeafTabHeaderEl(leaf);
    if (!tabHeaderEl || !tabHeaderEl.classList) return;

    // Obsidian在从自定义视图跳转到已有标签页时，部分主题会给目标标签页加临时高亮。
    // 这里去掉跳转高亮，只保留普通活动标签页样式。
    ['is-highlighted', 'mod-highlighted', 'mod-highlight', 'is-flashing', 'mod-flashing'].forEach(cls => {
      tabHeaderEl.classList.remove(cls);
    });
    tabHeaderEl.style.removeProperty('background');
    tabHeaderEl.style.removeProperty('background-color');

    const inner = tabHeaderEl.querySelector('.workspace-tab-header-inner');
    if (inner) {
      inner.style.removeProperty('background');
      inner.style.removeProperty('background-color');
    }
  }

  normalizeActiveTabHeadersSoon(leaf) {
    [0, 80, 180, 360].forEach(delay => {
      window.setTimeout(() => {
        this.normalizeTabHeaderState(leaf);
        this.decorateTabHeaders();
      }, delay);
    });
  }

  async openFileFromFolderPage(file, sourcePath) {
    if (!(file instanceof TFile)) return;

    const markdownLeaves = this.app.workspace.getLeavesOfType('markdown');
    for (const leaf of markdownLeaves) {
      const view = leaf.view;
      if (view instanceof MarkdownView && view.file instanceof TFile && view.file.path === file.path) {
        this.activateLeafNormally(leaf);
        this.normalizeActiveTabHeadersSoon(leaf);
        window.setTimeout(() => {
          this.renderAllMarkdownViews();
          this.decorateTabHeaders();
        }, 80);
        return;
      }
    }

    let openedLeaf = null;
    try {
      await this.app.workspace.openLinkText(file.path, sourcePath || file.path, false);
      openedLeaf = this.app.workspace.getActiveViewOfType(MarkdownView)?.leaf || null;
    } catch (error) {
      const leaf = this.app.workspace.getLeaf(true);
      await leaf.openFile(file);
      this.activateLeafNormally(leaf);
      openedLeaf = leaf;
    }

    this.normalizeActiveTabHeadersSoon(openedLeaf);
    window.setTimeout(() => {
      this.renderAllMarkdownViews();
      this.decorateTabHeaders();
    }, 120);
  }

  refreshFolderPageViews() {
    const leaves = this.app.workspace.getLeavesOfType(FOLDER_PAGE_VIEW_TYPE);
    for (const leaf of leaves) {
      if (leaf.view instanceof FolderPageView) {
        leaf.view.render();
      }
    }
  }

  getFolderStats(folder) {
    const stats = { fileCount: 0, folderCount: 0, size: 0, mtime: 0 };
    if (!(folder instanceof TFolder) || !Array.isArray(folder.children)) return stats;

    for (const child of folder.children) {
      if (child instanceof TFile) {
        stats.fileCount += 1;
        stats.size += child.stat && child.stat.size ? child.stat.size : 0;
        stats.mtime = Math.max(stats.mtime, child.stat && child.stat.mtime ? child.stat.mtime : 0);
      } else if (child instanceof TFolder) {
        stats.folderCount += 1;
        const childStats = this.getFolderStats(child);
        stats.fileCount += childStats.fileCount;
        stats.folderCount += childStats.folderCount;
        stats.size += childStats.size;
        stats.mtime = Math.max(stats.mtime, childStats.mtime);
      }
    }
    return stats;
  }

  formatModifiedTime(timestamp) {
    if (!timestamp) return '';
    try {
      const date = new Date(timestamp);
      return date.toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (error) {
      return '';
    }
  }

  formatFileSize(size) {
    const value = Number(size || 0);
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
    return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
  }

  async loadFolderIndex() {
    try {
      const indexFile = this.app.vault.getAbstractFileByPath(this.indexPath);
      if (indexFile instanceof TFile) {
        const raw = await this.app.vault.read(indexFile);
        this.folderIndex = JSON.parse(raw || '{"folders":{}}');
      }
    } catch (error) {
      console.error('Notion Page Decorator: failed to load folder index', error);
      this.folderIndex = { folders: {} };
    }
    if (!this.folderIndex || typeof this.folderIndex !== 'object') this.folderIndex = { folders: {} };
    if (!this.folderIndex.folders) this.folderIndex.folders = {};
  }

  async saveFolderIndex() {
    await this.ensureFolder(this.settings.assetsDir);
    const path = this.indexPath;
    const existing = this.app.vault.getAbstractFileByPath(path);
    const content = JSON.stringify(this.folderIndex, null, 2);
    if (existing instanceof TFile) {
      await this.app.vault.modify(existing, content);
    } else {
      await this.app.vault.create(path, content);
    }
  }

  async ensureFolder(folderPath) {
    const normalized = normalizePath(folderPath || this.settings.assetsDir);
    if (!normalized || normalized === '/') return;
    const parts = normalized.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (!existing) {
        await this.app.vault.createFolder(current);
      }
    }
  }

  async updateFileFrontmatter(file, updates) {
    if (!(file instanceof TFile)) return;
    await this.app.fileManager.processFrontMatter(file, fm => {
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === undefined || value === '') {
          delete fm[key];
        } else {
          fm[key] = value;
        }
      }
    });
    window.setTimeout(() => {
      this.renderAllMarkdownViews();
      this.decorateExplorer();
      this.decorateTabHeaders();
    }, 160);
  }

  openFileIconModal(file) {
    const current = getFrontmatterValue(this.app, file, this.settings.iconKey) || '';
    new TextIconModal(
      this.app,
      '设置图标',
      current,
      async value => {
        await this.setFileIcon(file, value);
        new Notice('已设置图标');
      },
      async () => {
        await this.updateFileFrontmatter(file, { [this.settings.iconKey]: null });
        new Notice('已设为无图标');
      },
      async imageFile => {
        const iconValue = await this.importIconImage(file.path, imageFile);
        if (iconValue) {
          await this.setFileIcon(file, iconValue);
          new Notice('已设置图片图标');
        }
      }
    ).open();
  }

  openFolderIconModal(folder) {
    const record = this.getFolderRecord(folder.path);
    new TextIconModal(
      this.app,
      '设置图标',
      record.icon || '',
      async value => {
        this.setFolderRecordValue(folder.path, 'icon', value);
        await this.saveFolderIndex();
        this.decorateExplorer();
        new Notice('已设置图标');
      },
      async () => {
        this.setFolderRecordValue(folder.path, 'icon', null);
        await this.saveFolderIndex();
        this.decorateExplorer();
        this.decorateTabHeaders();
        new Notice('已设为无图标');
      },
      async imageFile => {
        const iconValue = await this.importIconImage(folder.path || folder.name || 'folder', imageFile);
        if (iconValue) {
          this.setFolderRecordValue(folder.path, 'icon', iconValue);
          await this.saveFolderIndex();
          this.decorateExplorer();
          this.decorateTabHeaders();
          new Notice('已设置图片图标');
        }
      }
    ).open();
  }

  openFileColorModal(file) {
    const current = getFrontmatterValue(this.app, file, this.settings.colorKey) || '';
    new ColorPickerModal(
      this.app,
      this,
      '设置颜色',
      current,
      async value => {
        await this.updateFileFrontmatter(file, { [this.settings.colorKey]: value });
        this.addRecentColor(value);
        new Notice('已设置颜色');
      },
      async () => {
        await this.updateFileFrontmatter(file, { [this.settings.colorKey]: null });
        new Notice('已设为无颜色');
      }
    ).open();
  }

  openFolderColorModal(folder) {
    const record = this.getFolderRecord(folder.path);
    new ColorPickerModal(
      this.app,
      this,
      '设置颜色',
      record.color || '',
      async value => {
        this.setFolderRecordValue(folder.path, 'color', value);
        this.addRecentColor(value);
        await this.saveFolderIndex();
        this.decorateExplorer();
        new Notice('已设置颜色');
      },
      async () => {
        this.setFolderRecordValue(folder.path, 'color', null);
        await this.saveFolderIndex();
        this.decorateExplorer();
        new Notice('已设为无颜色');
      }
    ).open();
  }

  openCoverModal(file) {
    new CoverModal(this.app, this, file).open();
  }

  isImageFile(file) {
    if (!(file instanceof TFile)) return false;
    return IMAGE_EXTENSIONS.has(String(file.extension || '').toLowerCase());
  }

  getVaultImageFiles() {
    const files = this.app.vault.getFiles ? this.app.vault.getFiles() : [];
    return files
      .filter(file => this.isImageFile(file))
      .sort((a, b) => String(a.path || '').localeCompare(String(b.path || ''), 'zh-Hans-CN'));
  }

  async setCoverFromVaultFile(targetFile, coverFile, coverPosition = 50) {
    if (!(targetFile instanceof TFile)) return;
    if (!this.isImageFile(coverFile)) {
      new Notice('请选择图片文件');
      return;
    }

    const destPath = normalizePath(coverFile.path);
    const safeBase = this.getCoverBaseName(targetFile);
    await this.cleanupOldCoverFiles(targetFile, destPath, safeBase);

    const numericPosition = Number(coverPosition);
    const finalPosition = Number.isNaN(numericPosition) ? 50 : Math.max(0, Math.min(100, numericPosition));
    await this.updateFileFrontmatter(targetFile, {
      [this.settings.coverKey]: destPath,
      [this.settings.coverPositionKey]: finalPosition
    });
    new Notice('已设置封面');
  }

  async clearCover(file) {
    await this.updateFileFrontmatter(file, {
      [this.settings.coverKey]: null,
      [this.settings.coverPositionKey]: null
    });
    new Notice('已设为无封面');
  }

  async cleanupKnownDuplicateCovers() {
    if (this.knownCoverCleanupStarted) return;
    this.knownCoverCleanupStarted = true;
    const files = this.app.vault.getMarkdownFiles
      ? this.app.vault.getMarkdownFiles()
      : (this.app.vault.getFiles ? this.app.vault.getFiles().filter(file => file instanceof TFile && file.extension === 'md') : []);

    for (const file of files) {
      if (!(file instanceof TFile)) continue;
      const currentCover = getFrontmatterValue(this.app, file, this.settings.coverKey);
      if (!currentCover) continue;
      const keepPath = normalizePath(String(currentCover));
      const safeBase = this.getCoverBaseName(file);
      await this.cleanupOldCoverFiles(file, keepPath, safeBase);
    }
  }

  getCoverBaseNameFromPath(path, basename) {
    const pathParts = String(path || '')
      .split('/')
      .filter(Boolean)
      .map(part => part.replace(/\.md$/i, ''));
    if (pathParts.length && basename) pathParts[pathParts.length - 1] = basename;
    return pathParts
      .map(part => String(part || '').replace(/[\/:*?"<>|#^[\]]/g, '_').trim())
      .filter(Boolean)
      .join('-')
      .slice(0, 96) || 'cover';
  }

  getCoverBaseName(targetFile) {
    return this.getCoverBaseNameFromPath(
      targetFile && targetFile.path ? targetFile.path : '',
      targetFile && targetFile.basename ? targetFile.basename : ''
    );
  }

  async cleanupOldCoverFiles(targetFile, keepPath, safeBase) {
    const coverDir = normalizePath(`${this.settings.assetsDir}/covers`);
    const normalizedKeepPath = normalizePath(keepPath || '');
    const candidates = new Map();
    const currentCover = getFrontmatterValue(this.app, targetFile, this.settings.coverKey);

    if (currentCover) {
      const normalizedCurrent = normalizePath(String(currentCover));
      if (normalizedCurrent !== normalizedKeepPath) candidates.set(normalizedCurrent, normalizedCurrent);
    }

    if (this.app.vault.getFiles) {
      for (const file of this.app.vault.getFiles()) {
        if (!(file instanceof TFile)) continue;
        const normalizedPath = normalizePath(file.path);
        if (!normalizedPath.startsWith(`${coverDir}/`)) continue;
        if (file.basename !== safeBase) continue;
        if (normalizedPath === normalizedKeepPath) continue;
        candidates.set(normalizedPath, normalizedPath);
      }
    }

    for (const path of candidates.values()) {
      const abstractFile = this.app.vault.getAbstractFileByPath(path);
      if (!(abstractFile instanceof TFile)) continue;
      try {
        await this.app.vault.delete(abstractFile);
      } catch (error) {
        console.warn('Notion Page Decorator: failed to delete old cover', path, error);
      }
    }
  }

  isManagedCoverPath(path) {
    const coverDir = normalizePath(`${this.settings.assetsDir}/covers`);
    const normalized = normalizePath(path || '');
    return !!normalized && normalized.startsWith(`${coverDir}/`);
  }

  getMarkdownFilesInFolder(folder) {
    const result = [];
    const walk = current => {
      if (!(current instanceof TFolder) || !Array.isArray(current.children)) return;
      for (const child of current.children) {
        if (child instanceof TFile && child.extension === 'md') {
          result.push(child);
        } else if (child instanceof TFolder) {
          walk(child);
        }
      }
    };
    walk(folder);
    return result;
  }

  async syncCoverForMovedMarkdownFile(file, oldPath) {
    if (!(file instanceof TFile) || file.extension !== 'md') return;

    const currentCover = getFrontmatterValue(this.app, file, this.settings.coverKey);
    if (!currentCover) return;

    const normalizedCoverPath = normalizePath(String(currentCover));
    if (!this.isManagedCoverPath(normalizedCoverPath)) return;

    const coverFile = this.app.vault.getAbstractFileByPath(normalizedCoverPath);
    if (!(coverFile instanceof TFile)) return;

    const oldBase = this.getCoverBaseNameFromPath(oldPath || file.path, file.basename || '');
    const newBase = this.getCoverBaseName(file);
    if (!newBase || oldBase === newBase) return;

    // 只同步插件自己按笔记路径命名的封面。用户手动选择的vault内图片不会被移动。
    if (coverFile.basename !== oldBase && coverFile.basename !== newBase) return;

    const ext = String(coverFile.extension || '').toLowerCase() || 'png';
    const finalPath = normalizePath(`${this.settings.assetsDir}/covers/${newBase}.${ext}`);

    if (normalizePath(coverFile.path) !== finalPath) {
      const existing = this.app.vault.getAbstractFileByPath(finalPath);
      if (existing instanceof TFile && existing.path !== coverFile.path) {
        try {
          await this.app.vault.delete(existing);
        } catch (error) {
          console.warn('Notion Page Decorator: failed to delete stale cover before rename', finalPath, error);
          return;
        }
      }
      try {
        await this.app.vault.rename(coverFile, finalPath);
      } catch (error) {
        console.warn('Notion Page Decorator: failed to rename cover file', coverFile.path, finalPath, error);
        return;
      }
    }

    await this.updateFileFrontmatter(file, {
      [this.settings.coverKey]: finalPath
    });
    await this.cleanupOldCoverFiles(file, finalPath, newBase);
  }

  async syncCoversForRenamedAbstractFile(abstractFile, oldPath) {
    if (!(abstractFile instanceof TFile) && !(abstractFile instanceof TFolder)) return;

    const assetsDir = normalizePath(this.settings.assetsDir || '_assets');
    const newPath = normalizePath(abstractFile.path || '');
    const normalizedOldPath = normalizePath(oldPath || '');
    if (!normalizedOldPath || newPath === normalizedOldPath) return;
    if (newPath === assetsDir || newPath.startsWith(`${assetsDir}/`) || normalizedOldPath === assetsDir || normalizedOldPath.startsWith(`${assetsDir}/`)) return;

    if (abstractFile instanceof TFile) {
      await this.syncCoverForMovedMarkdownFile(abstractFile, normalizedOldPath);
      return;
    }

    const files = this.getMarkdownFilesInFolder(abstractFile);
    for (const file of files) {
      const currentPath = normalizePath(file.path || '');
      if (!currentPath.startsWith(`${newPath}/`)) continue;
      const suffix = currentPath.slice(newPath.length);
      const oldFilePath = normalizePath(`${normalizedOldPath}${suffix}`);
      await this.syncCoverForMovedMarkdownFile(file, oldFilePath);
    }
  }

  async importCoverFile(targetFile, imageFile, coverPosition = 50) {
    if (!(targetFile instanceof TFile)) return;
    if (!imageFile || !imageFile.type || !imageFile.type.startsWith('image/')) {
      new Notice('请选择图片文件');
      return;
    }

    const coverDir = normalizePath(`${this.settings.assetsDir}/covers`);
    await this.ensureFolder(coverDir);

    const originalName = imageFile.name || 'cover.png';
    const extMatch = originalName.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
    const safeBase = this.getCoverBaseName(targetFile);
    const destPath = normalizePath(`${coverDir}/${safeBase}.${ext}`);

    const arrayBuffer = await imageFile.arrayBuffer();
    const existingCover = this.app.vault.getAbstractFileByPath(destPath);
    if (existingCover instanceof TFile) {
      await this.app.vault.modifyBinary(existingCover, arrayBuffer);
    } else {
      await this.app.vault.createBinary(destPath, arrayBuffer);
    }

    await this.cleanupOldCoverFiles(targetFile, destPath, safeBase);

    const numericPosition = Number(coverPosition);
    const finalPosition = Number.isNaN(numericPosition) ? 50 : Math.max(0, Math.min(100, numericPosition));
    await this.updateFileFrontmatter(targetFile, {
      [this.settings.coverKey]: destPath,
      [this.settings.coverPositionKey]: finalPosition
    });
    new Notice('已设置封面');
  }



  isImageIconValue(value) {
    return String(value || '').trim().startsWith('image:');
  }

  getImageIconPath(value) {
    const raw = String(value || '').trim();
    return raw.startsWith('image:') ? normalizePath(raw.slice(6)) : '';
  }

  getIconBaseName(sourcePath) {
    return String(sourcePath || 'icon')
      .replace(/\.md$/i, '')
      .split('/')
      .filter(Boolean)
      .map(part => String(part || '').replace(/[\/:*?"<>|#^[\]]/g, '_').trim())
      .filter(Boolean)
      .join('-')
      .slice(0, 96) || 'icon';
  }

  async importIconImage(sourcePath, imageFile) {
    if (!imageFile || !imageFile.type || !imageFile.type.startsWith('image/')) {
      new Notice('请选择图片文件');
      return '';
    }
    const iconDir = normalizePath(`${this.settings.assetsDir}/icons`);
    await this.ensureFolder(iconDir);
    const originalName = imageFile.name || 'icon.png';
    const extMatch = originalName.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
    const safeBase = this.getIconBaseName(sourcePath);
    const destPath = normalizePath(`${iconDir}/${safeBase}.${ext}`);
    const arrayBuffer = await imageFile.arrayBuffer();
    const existing = this.app.vault.getAbstractFileByPath(destPath);
    if (existing instanceof TFile) {
      await this.app.vault.modifyBinary(existing, arrayBuffer);
    } else {
      await this.app.vault.createBinary(destPath, arrayBuffer);
    }
    return `image:${destPath}`;
  }

  createIconElement(icon, cls) {
    const iconEl = createEl('span', { cls });
    this.fillIconElement(iconEl, icon);
    return iconEl;
  }

  isObsidianIconValue(value) {
    return String(value || '').trim().startsWith('obsidian:');
  }

  getObsidianIconName(value) {
    const raw = String(value || '').trim();
    return raw.startsWith('obsidian:') ? raw.slice(9) : '';
  }

  getDefaultExplorerIcon(abstractFile) {
    if (abstractFile instanceof TFolder) return 'obsidian:folder';
    if (!(abstractFile instanceof TFile)) return 'obsidian:file';
    const ext = String(abstractFile.extension || '').toLowerCase();
    if (ext === 'md') return 'obsidian:file-text';
    if (ext === 'canvas') return 'obsidian:layout-dashboard';
    if (ext === 'base') return 'obsidian:database';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'].includes(ext)) return 'obsidian:image';
    if (['pdf'].includes(ext)) return 'obsidian:file-text';
    if (['json', 'csv'].includes(ext)) return 'obsidian:database';
    return 'obsidian:file';
  }

  fillIconElement(iconEl, icon) {
    const value = String(icon || '').trim();
    iconEl.empty();
    iconEl.classList.toggle('npd-icon-is-image', this.isImageIconValue(value));
    iconEl.classList.toggle('npd-icon-is-obsidian', this.isObsidianIconValue(value));
    if (this.isObsidianIconValue(value)) {
      const iconName = this.getObsidianIconName(value) || 'file';
      try {
        setIcon(iconEl, iconName);
      } catch (error) {
        iconEl.textContent = '';
      }
      return;
    }
    if (this.isImageIconValue(value)) {
      const iconPath = this.getImageIconPath(value);
      const iconFile = this.app.vault.getAbstractFileByPath(iconPath);
      if (iconFile instanceof TFile) {
        const img = createEl('img', { attr: { alt: 'page icon' } });
        img.src = this.app.vault.getResourcePath(iconFile);
        iconEl.appendChild(img);
        return;
      }
    }
    iconEl.textContent = value;
  }

  async setFileIcon(file, value) {
    const icon = String(value || '').trim();
    if (!icon) {
      await this.updateFileFrontmatter(file, { [this.settings.iconKey]: null });
      return;
    }
    await this.updateFileFrontmatter(file, { [this.settings.iconKey]: icon });
  }

  addRecentColor(color) {
    const value = expandHexColor(color);
    if (!value) return;
    const current = Array.isArray(this.settings.recentColors)
      ? this.settings.recentColors.map(expandHexColor).filter(Boolean)
      : [];
    this.settings.recentColors = [value, ...current.filter(item => item !== value)].slice(0, 10);
    this.saveSettings();
  }

  handleExplorerFolderDoubleClick(event) {
    const target = event.target && event.target.closest ? event.target.closest('.nav-folder-title[data-path]') : null;
    if (!target) return;
    const path = normalizePath(target.getAttribute('data-path') || '');
    if (!path || this.isPluginAssetPath(path)) return;
    const folder = this.app.vault.getAbstractFileByPath(path);
    if (!(folder instanceof TFolder)) return;
    event.preventDefault();
    event.stopPropagation();
    this.openFolderPage(path);
  }

  beginCoverRepositionForFile(file) {
    if (!(file instanceof TFile)) return;
    const leaves = this.app.workspace.getLeavesOfType('markdown');
    for (const leaf of leaves) {
      if (!(leaf.view instanceof MarkdownView)) continue;
      if (!leaf.view.file || leaf.view.file.path !== file.path) continue;
      const container = leaf.view.containerEl;
      const coverEl = container && container.querySelector('.npd-page-cover');
      const img = coverEl && coverEl.querySelector('img');
      if (coverEl && img) {
        const current = getFrontmatterValue(this.app, file, this.settings.coverPositionKey);
        this.beginCoverReposition(file, coverEl, img, current || 50);
        return;
      }
    }
    new Notice('当前页面没有可调整的封面');
  }

  beginCoverReposition(file, coverEl, img, initialPosition) {
    if (!(file instanceof TFile)) return;
    if (this.coverRepositionCleanup) this.coverRepositionCleanup();

    let position = Number(initialPosition);
    if (Number.isNaN(position)) position = 50;
    const originalPosition = Math.max(0, Math.min(100, position));
    position = originalPosition;

    const normalToolbar = coverEl.querySelector('.npd-cover-toolbar');
    if (normalToolbar) normalToolbar.style.display = 'none';

    const guide = createEl('div', { cls: 'npd-cover-drag-guide', text: '拖动图片以调整位置' });
    const actions = createEl('div', { cls: 'npd-cover-reposition-actions' });
    const saveButton = createEl('button', { cls: 'npd-cover-action', text: '保存位置' });
    const cancelButton = createEl('button', { cls: 'npd-cover-action', text: '取消' });
    actions.append(saveButton, cancelButton);
    coverEl.append(guide, actions);
    coverEl.classList.add('npd-cover-repositioning');

    let dragging = false;
    let startY = 0;
    let startPosition = position;

    const getY = event => {
      if (event.touches && event.touches.length) return event.touches[0].clientY;
      if (event.changedTouches && event.changedTouches.length) return event.changedTouches[0].clientY;
      return event.clientY;
    };

    const applyPosition = value => {
      position = Math.max(0, Math.min(100, value));
      img.style.objectPosition = `50% ${position}%`;
    };

    const onStart = event => {
      if (event.target && event.target.closest && event.target.closest('.npd-cover-reposition-actions')) return;
      dragging = true;
      startY = getY(event);
      startPosition = position;
      coverEl.classList.add('is-dragging');
      event.preventDefault();
    };

    const onMove = event => {
      if (!dragging) return;
      const height = Math.max(1, coverEl.clientHeight || 1);
      const delta = ((getY(event) - startY) / height) * 100;
      applyPosition(startPosition - delta);
      event.preventDefault();
    };

    const onEnd = () => {
      dragging = false;
      coverEl.classList.remove('is-dragging');
    };

    const cleanup = () => {
      coverEl.classList.remove('npd-cover-repositioning', 'is-dragging');
      if (normalToolbar) normalToolbar.style.display = '';
      guide.remove();
      actions.remove();
      coverEl.removeEventListener('mousedown', onStart, true);
      coverEl.removeEventListener('touchstart', onStart, true);
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('touchmove', onMove, true);
      window.removeEventListener('mouseup', onEnd, true);
      window.removeEventListener('touchend', onEnd, true);
      window.removeEventListener('touchcancel', onEnd, true);
      if (this.coverRepositionCleanup === cleanup) this.coverRepositionCleanup = null;
    };

    coverEl.addEventListener('mousedown', onStart, true);
    coverEl.addEventListener('touchstart', onStart, { capture: true, passive: false });
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('touchmove', onMove, { capture: true, passive: false });
    window.addEventListener('mouseup', onEnd, true);
    window.addEventListener('touchend', onEnd, true);
    window.addEventListener('touchcancel', onEnd, true);

    saveButton.addEventListener('click', async event => {
      event.preventDefault();
      event.stopPropagation();
      await this.updateFileFrontmatter(file, { [this.settings.coverPositionKey]: Math.round(position) });
      cleanup();
      new Notice('已保存封面位置');
    });

    cancelButton.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      applyPosition(originalPosition);
      cleanup();
    });

    this.coverRepositionCleanup = cleanup;
  }

  getFolderRecord(path) {
    if (!this.folderIndex.folders[path]) this.folderIndex.folders[path] = {};
    return this.folderIndex.folders[path];
  }

  setFolderRecordValue(path, key, value) {
    const record = this.getFolderRecord(path);
    if (value === null || value === undefined || value === '') {
      delete record[key];
    } else {
      record[key] = value;
    }
    if (!record.icon && !record.color) {
      delete this.folderIndex.folders[path];
    }
  }

  getFileMeta(file) {
    return {
      icon: getFrontmatterValue(this.app, file, this.settings.iconKey),
      cover: getFrontmatterValue(this.app, file, this.settings.coverKey),
      coverPosition: getFrontmatterValue(this.app, file, this.settings.coverPositionKey),
      color: getFrontmatterValue(this.app, file, this.settings.colorKey)
    };
  }

  renderAllMarkdownViews() {
    const leaves = this.app.workspace.getLeavesOfType('markdown');
    for (const leaf of leaves) {
      if (leaf.view instanceof MarkdownView) {
        this.renderMarkdownView(leaf.view);
      }
    }
  }

  getTitleLayoutMetrics(container, titleEl) {
    const viewContent = container && container.querySelector ? container.querySelector('.view-content') : null;
    const leafContent = container && container.querySelector ? container.querySelector('.workspace-leaf-content') : null;
    const widthSource = viewContent || leafContent || container;
    const widthRect = widthSource && widthSource.getBoundingClientRect ? widthSource.getBoundingClientRect() : null;
    const titleRect = titleEl && titleEl.getBoundingClientRect ? titleEl.getBoundingClientRect() : null;
    const width = widthRect && widthRect.width ? widthRect.width : (window.innerWidth || 9999);
    const titleLeftSpace = widthRect && titleRect ? Math.max(0, titleRect.left - widthRect.left) : 9999;
    return { width, titleLeftSpace };
  }

  shouldUseTopIconLayout(container, titleEl) {
    const mode = this.settings.iconLayoutMode || 'auto';
    if (mode === 'top') return true;
    if (mode === 'side') return false;

    const threshold = Number(this.settings.phoneIconLayoutWidth || 560);
    const metrics = this.getTitleLayoutMetrics(container, titleEl);

    // 窄屏或标题左侧空间不足时，标题左侧伪元素会被挤出可视区。
    // 这时切换为标题上方图标，避免手机端和窄窗口PC端图标消失。
    const requiredLeftSpace = 68;
    return metrics.width <= threshold || metrics.titleLeftSpace < requiredLeftSpace;
  }

  renderTopPageIcon(container, titleEl, file, icon, hasCover) {
    const iconEl = this.createIconElement(icon, 'npd-mobile-page-icon');
    if (hasCover) iconEl.classList.add('npd-mobile-page-icon-with-cover');
    if (Platform.isMobileApp) iconEl.classList.add('npd-mobile-platform-icon');
    iconEl.setAttribute('data-npd-file-path', file.path);
    iconEl.setAttribute('title', '点击可更改图标');
    iconEl.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      this.openFileIconModal(file);
    });

    const parent = titleEl.parentElement || container.querySelector('.view-content') || container;
    if (titleEl.parentElement) {
      titleEl.parentElement.insertBefore(iconEl, titleEl);
    } else {
      parent.prepend(iconEl);
    }
  }

  startPageResizeObserver() {
    if (typeof ResizeObserver === 'undefined') return;
    this.stopPageResizeObserver();

    const observer = new ResizeObserver(() => this.scheduleCoverFlowSync());
    this.pageResizeObserver = observer;
    this.pageResizeObserverTargets = new WeakSet();

    const attachTargets = () => {
      document.querySelectorAll('.workspace-leaf-content, .view-content, .markdown-source-view, .markdown-reading-view, .cm-scroller').forEach(el => {
        if (this.pageResizeObserverTargets.has(el)) return;
        this.pageResizeObserverTargets.add(el);
        observer.observe(el);
      });
    };

    attachTargets();
    const mutationObserver = new MutationObserver(() => {
      attachTargets();
      this.scheduleCoverFlowSync();
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });
    this.pageResizeMutationObserver = mutationObserver;
    this.register(() => this.stopPageResizeObserver());
  }

  stopPageResizeObserver() {
    if (this.pageResizeObserver) {
      this.pageResizeObserver.disconnect();
      this.pageResizeObserver = null;
    }
    if (this.pageResizeMutationObserver) {
      this.pageResizeMutationObserver.disconnect();
      this.pageResizeMutationObserver = null;
    }
    if (this.coverFlowSyncRaf) {
      window.cancelAnimationFrame(this.coverFlowSyncRaf);
      this.coverFlowSyncRaf = null;
    }
    this.pageResizeObserverTargets = new WeakSet();
  }

  scheduleCoverFlowSync() {
    if (this.coverFlowSyncRaf) return;
    this.coverFlowSyncRaf = window.requestAnimationFrame(() => {
      this.coverFlowSyncRaf = null;
      this.syncAllCoverFlowMetrics();
    });
  }

  getCoverFlowWidthSource(container) {
    if (!container || !container.querySelector) return container;
    return container.querySelector('.markdown-source-view .cm-scroller')
      || container.querySelector('.markdown-reading-view')
      || container.querySelector('.view-content')
      || container;
  }

  syncCoverFlowMetrics(coverEl, container) {
    if (!coverEl || !container || !coverEl.parentElement) return;
    const widthSource = this.getCoverFlowWidthSource(container);
    if (!widthSource || !widthSource.getBoundingClientRect) return;

    const sourceRect = widthSource.getBoundingClientRect();
    const parentRect = coverEl.parentElement.getBoundingClientRect();
    if (!sourceRect.width || !parentRect.width) return;

    const width = Math.round(sourceRect.width);
    const offset = Math.round(sourceRect.left - parentRect.left);
    coverEl.style.setProperty('--npd-cover-flow-width', `${width}px`);
    coverEl.style.setProperty('--npd-cover-flow-offset', `${offset}px`);
  }

  syncAllCoverFlowMetrics() {
    document.querySelectorAll('.npd-page-cover').forEach(coverEl => {
      const container = coverEl.closest('.workspace-leaf-content') || coverEl.closest('.view-content') || document.body;
      this.syncCoverFlowMetrics(coverEl, container);
    });
  }

  renderMarkdownView(view) {
    const container = view.containerEl;
    const file = view.file;
    if (!container) return;

    container.style.setProperty('--npd-page-icon-size', `${this.normalizePixelValue(this.settings.pageIconSize, 96, 56, 140)}px`);
    container.style.setProperty('--npd-page-icon-title-gap', `${this.normalizePixelValue(this.settings.pageIconTitleGap, 22, 0, 64)}px`);
    container.style.setProperty('--npd-no-icon-title-top-margin', `${this.normalizePixelValue(this.settings.noIconTitleTopMargin, 44, 0, 120)}px`);

    container.classList.toggle('npd-hide-properties', !!this.settings.hideProperties);

    container.querySelectorAll('.npd-page-cover').forEach(el => el.remove());
    container.querySelectorAll('.npd-page-icon, .npd-mobile-page-icon, .npd-title-icon, .npd-title-inline-icon').forEach(el => el.remove());
    container.querySelectorAll('.npd-title-row').forEach(el => el.classList.remove('npd-title-row'));
    container.querySelectorAll('.npd-title-has-inline-icon').forEach(el => el.classList.remove('npd-title-has-inline-icon'));
    container.querySelectorAll('.npd-title-with-side-icon').forEach(el => {
      el.classList.remove('npd-title-with-side-icon');
      el.removeAttribute('data-npd-icon');
      el.removeAttribute('data-npd-file-path');
    });

    if (!this.settings.showPageHeader || !(file instanceof TFile)) return;

    const meta = this.getFileMeta(file);
    const icon = meta.icon ? String(meta.icon).trim() : '';
    const cover = meta.cover ? String(meta.cover).trim() : '';
    const titleEl = container.querySelector('.inline-title');
    const viewContent = container.querySelector('.view-content');

    let hasRenderedCover = false;
    if (cover && viewContent) {
      const coverFile = this.app.vault.getAbstractFileByPath(normalizePath(cover));
      if (coverFile instanceof TFile) {
        const coverEl = createEl('div', { cls: 'npd-page-cover' });
        coverEl.classList.add(this.settings.coverStyle === 'gradient' ? 'npd-cover-style-gradient' : 'npd-cover-style-solid');
        const img = createEl('img', { attr: { alt: 'page cover' } });
        img.src = this.app.vault.getResourcePath(coverFile);
        const height = this.getCurrentCoverHeight();
        coverEl.style.height = `${height}px`;
        coverEl.style.setProperty('--npd-cover-height', `${height}px`);
        const position = Number(meta.coverPosition);
        const safePosition = Number.isNaN(position) ? 50 : Math.max(0, Math.min(100, position));
        img.style.objectPosition = `50% ${safePosition}%`;

        coverEl.append(img);
        const coverParent = titleEl && titleEl.parentElement ? titleEl.parentElement : viewContent;
        if (titleEl && titleEl.parentElement) {
          titleEl.parentElement.insertBefore(coverEl, titleEl);
        } else {
          viewContent.prepend(coverEl);
        }
        this.syncCoverFlowMetrics(coverEl, container);
        hasRenderedCover = true;
      }
    }

    if (icon && titleEl) {
      this.renderTopPageIcon(container, titleEl, file, icon, hasRenderedCover);
    }
  }

  removeInjectedPageElements() {
    document.querySelectorAll('.workspace-leaf-content').forEach(el => el.classList.remove('npd-hide-properties'));
    document.querySelectorAll('.npd-page-cover').forEach(el => el.remove());
    document.querySelectorAll('.npd-page-icon, .npd-mobile-page-icon, .npd-title-icon, .npd-title-inline-icon').forEach(el => el.remove());
    document.querySelectorAll('.npd-title-row').forEach(el => el.classList.remove('npd-title-row'));
    document.querySelectorAll('.npd-title-has-inline-icon').forEach(el => el.classList.remove('npd-title-has-inline-icon'));
    document.querySelectorAll('.npd-title-with-side-icon').forEach(el => {
      el.classList.remove('npd-title-with-side-icon');
      el.removeAttribute('data-npd-icon');
      el.removeAttribute('data-npd-file-path');
    });
  }

  getExplorerDepth(path, isFolder) {
    const parts = String(path || '').split('/').filter(Boolean);
    if (!parts.length) return 0;
    return isFolder ? Math.max(0, parts.length - 1) : Math.max(0, parts.length - 1);
  }

  applyExplorerStripeIndent(titleEl, path, isFolder) {
    const depth = this.getExplorerDepth(path, isFolder);
    const base = 4;
    const step = 18;
    titleEl.style.setProperty('--npd-stripe-left', `${base + depth * step}px`);
  }

  getLeafTabHeaderEl(leaf) {
    return leaf && (leaf.tabHeaderEl || (leaf.view && leaf.view.leaf && leaf.view.leaf.tabHeaderEl)) || null;
  }

  applyTabHeaderIcon(tabHeaderEl, icon) {
    const value = icon ? String(icon).trim() : '';
    if (!tabHeaderEl || !value) return;
    const titleEl = tabHeaderEl.querySelector('.workspace-tab-header-inner-title');
    if (!titleEl) return;
    if (!tabHeaderEl.classList || !tabHeaderEl.classList.contains('workspace-tab-header')) return;
    if (tabHeaderEl.querySelector('.npd-tab-header-icon')) return;

    const iconEl = this.createIconElement(value, 'npd-tab-header-icon');
    iconEl.setAttribute('aria-hidden', 'true');
    titleEl.parentElement.insertBefore(iconEl, titleEl);
  }

  decorateTabHeaders() {
    this.removeTabHeaderDecorations();
    if (!this.settings.showPageHeader) return;

    const uniqueTitleMap = new Map();

    const markdownLeaves = this.app.workspace.getLeavesOfType('markdown');
    for (const leaf of markdownLeaves) {
      if (!(leaf.view instanceof MarkdownView)) continue;
      const file = leaf.view.file;
      if (!(file instanceof TFile)) continue;

      const meta = this.getFileMeta(file);
      const icon = meta.icon ? String(meta.icon).trim() : '';
      if (!icon) continue;

      if (!uniqueTitleMap.has(file.basename)) uniqueTitleMap.set(file.basename, []);
      uniqueTitleMap.get(file.basename).push({ file, icon });

      const tabHeaderEl = this.getLeafTabHeaderEl(leaf);
      if (tabHeaderEl) this.applyTabHeaderIcon(tabHeaderEl, icon);
    }

    const folderLeaves = this.app.workspace.getLeavesOfType(FOLDER_PAGE_VIEW_TYPE);
    for (const leaf of folderLeaves) {
      if (!(leaf.view instanceof FolderPageView)) continue;
      const tabHeaderEl = this.getLeafTabHeaderEl(leaf);
      if (!tabHeaderEl) continue;
      tabHeaderEl.classList.add('npd-folder-tab-header');

      const folderPath = normalizePath(leaf.view.folderPath || '');
      const record = folderPath ? (this.folderIndex.folders[folderPath] || {}) : {};
      const icon = record.icon ? String(record.icon).trim() : '';
      if (icon) this.applyTabHeaderIcon(tabHeaderEl, icon);
    }

    document.querySelectorAll('.workspace-tab-header .workspace-tab-header-inner-title').forEach(titleEl => {
      const tabHeaderEl = titleEl.closest('.workspace-tab-header');
      if (!tabHeaderEl || tabHeaderEl.querySelector('.npd-tab-header-icon')) return;
      if (tabHeaderEl.classList.contains('npd-folder-tab-header')) return;

      const title = String(titleEl.textContent || '').trim();
      const matches = uniqueTitleMap.get(title) || [];
      if (matches.length !== 1) return;
      this.applyTabHeaderIcon(tabHeaderEl, matches[0].icon);
    });
  }

  removeTabHeaderDecorations() {
    document.querySelectorAll('.npd-tab-header-icon').forEach(el => el.remove());
    document.querySelectorAll('.npd-folder-tab-header').forEach(el => el.classList.remove('npd-folder-tab-header'));
  }

  getNormalizedAssetsDir() {
    return normalizePath(this.settings.assetsDir || DEFAULT_SETTINGS.assetsDir || '_assets');
  }

  getPluginAssetDirs() {
    const dirs = [this.getNormalizedAssetsDir(), 'assets', '_notion-assets'];
    return Array.from(new Set(dirs.map(dir => normalizePath(dir || '')).filter(Boolean)));
  }

  isPluginAssetPath(path) {
    const normalized = normalizePath(path || '');
    return this.getPluginAssetDirs().some(dir => normalized === dir || normalized.startsWith(`${dir}/`));
  }

  hideAssetsFolderInExplorer() {
    if (this.settings.showCoverFiles) return;
    const assetDirs = this.getPluginAssetDirs();
    if (!assetDirs.length) return;

    document.querySelectorAll('.nav-folder-title[data-path]').forEach(titleEl => {
      const path = normalizePath(titleEl.getAttribute('data-path') || '');
      if (!assetDirs.some(dir => path === dir || path.startsWith(`${dir}/`))) return;
      const folderEl = titleEl.closest('.nav-folder');
      if (folderEl) folderEl.classList.add('npd-hidden-assets-folder');
    });
  }

  decorateExplorer() {
    this.removeExplorerDecorations();
    this.hideAssetsFolderInExplorer();

    const explorerItems = document.querySelectorAll('.nav-file-title, .nav-folder-title');
    for (const titleEl of explorerItems) {
      const path = titleEl.getAttribute('data-path');
      if (!path) continue;
      if (this.isPluginAssetPath(path)) continue;

      const isFolder = titleEl.classList.contains('nav-folder-title');
      if (isFolder) {
        const record = this.folderIndex.folders[path] || {};
        this.applyExplorerIcon(titleEl, record.icon || this.getDefaultExplorerIcon(this.app.vault.getAbstractFileByPath(path)), '.nav-folder-title-content');
        const color = normalizeCssColor(record.color);
        if (this.settings.showExplorerColors && color) {
          titleEl.classList.add('npd-folder-color');
          titleEl.style.setProperty('--npd-color', color);
          this.applyExplorerStripeIndent(titleEl, path, true);
        }
        this.applyExplorerNoteCount(titleEl, path);
        continue;
      }

      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) continue;
      const meta = this.getFileMeta(file);
      this.applyExplorerIcon(titleEl, meta.icon || this.getDefaultExplorerIcon(file), '.nav-file-title-content');
      const color = normalizeCssColor(meta.color);
      if (this.settings.showExplorerColors && color) {
        titleEl.classList.add('npd-file-color');
        titleEl.style.setProperty('--npd-color', color);
        this.applyExplorerStripeIndent(titleEl, path, false);
      }
    }
  }

  applyExplorerNoteCount(titleEl, folderPath) {
    if (!this.settings.showExplorerNoteCounts) return;
    const folder = this.app.vault.getAbstractFileByPath(folderPath);
    if (!(folder instanceof TFolder)) return;
    const count = this.getFolderNoteCount(folder);
    const contentEl = titleEl.querySelector('.nav-folder-title-content') || titleEl;
    const countEl = createEl('span', { cls: 'npd-explorer-note-count', text: String(count) });
    countEl.setAttribute('aria-label', `${count}个文件`);
    if (contentEl.parentElement) {
      contentEl.parentElement.appendChild(countEl);
    } else {
      titleEl.appendChild(countEl);
    }
  }

  getFolderNoteCount(folder) {
    if (!(folder instanceof TFolder) || !Array.isArray(folder.children)) return 0;
    let count = 0;
    for (const child of folder.children) {
      if (this.isPluginAssetPath(child.path || '')) continue;
      if (child instanceof TFile) {
        if (child.extension === 'md') count += 1;
      } else if (child instanceof TFolder) {
        count += this.getFolderNoteCount(child);
      }
    }
    return count;
  }

  applyExplorerIcon(titleEl, icon, contentSelector) {
    if (!this.settings.showExplorerIcons) return;
    const value = icon ? String(icon).trim() : '';
    if (!value) return;
    const contentEl = titleEl.querySelector(contentSelector) || titleEl;
    const iconEl = this.createIconElement(value, 'npd-explorer-icon');
    iconEl.setAttribute('aria-hidden', 'true');
    if (contentEl.parentElement) {
      contentEl.parentElement.insertBefore(iconEl, contentEl);
    } else {
      titleEl.prepend(iconEl);
    }
  }

  removeExplorerDecorations() {
    document.querySelectorAll('.npd-explorer-icon').forEach(el => el.remove());
    document.querySelectorAll('.npd-explorer-note-count').forEach(el => el.remove());
    document.querySelectorAll('.npd-hidden-assets-folder').forEach(el => el.classList.remove('npd-hidden-assets-folder'));
    document.querySelectorAll('.npd-file-color, .npd-folder-color').forEach(el => {
      el.classList.remove('npd-file-color', 'npd-folder-color');
      el.style.removeProperty('--npd-color');
      el.style.removeProperty('--npd-stripe-left');
    });
  }
};
