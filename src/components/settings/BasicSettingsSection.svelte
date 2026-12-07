<script lang="ts">
  import { tick } from 'svelte'
  import {
    cloneSettingsForm,
    themeOptions,
    type SettingsFormModel,
  } from '../../lib/settingsForm'
  import ColorAlphaInput from '../ColorAlphaInput.svelte'
  import Switch from '../ui/Switch.svelte'
  import Tooltip from '../ui/Tooltip.svelte'
  import Slider from '../ui/Slider.svelte'
  import { emojiToFavicon, imageFileToFavicon, isInlineFavicon } from '../../lib/faviconImage'

  export let form: SettingsFormModel
  export let saving = false

  let emojiInput = ''
  let iconMessage = ''
  let inlineFavicon = false
  let inlineFaviconSize = ''

  $: inlineFavicon = isInlineFavicon(form.favicon_url)
  $: inlineFaviconSize = inlineFavicon
    ? `${(form.favicon_url.length / 1024).toFixed(1)} KB`
    : ''

  // 预览图加载失败时先藏起来，避免设置页出现一个破图标。
  let previewSrc = ''
  let previewFailed = false
  $: {
    const next = form.favicon_url.trim() || '/icon.png'
    if (next !== previewSrc) {
      previewSrc = next
      previewFailed = false
    }
  }

  async function syncForm(): Promise<void> {
    await tick()
    form = cloneSettingsForm(form)
  }

  // 上传的图片在浏览器里缩到 64px 以内再存成 data URI，
  // 所以既不需要对象存储，也不会把聚合数据撑大。
  async function handleFaviconFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return

    iconMessage = ''
    const result = await imageFileToFavicon(file)
    if (!result.ok) {
      iconMessage = result.reason === 'too-large'
        ? '这张图缩小后仍超过 14 KB，换一张更简洁的（纯色底 + 单一图形最合适）'
        : '这个文件读不成图片，试试 PNG / JPG / SVG'
      return
    }
    form.favicon_url = result.value
    emojiInput = ''
    await syncForm()
  }

  // 用 change 而不是 input：一个 emoji 可能由多个码位组成（肤色、ZWJ 序列），
  // 按字符触发会把半截序列画成错误结果。
  function applyEmoji(): void {
    const value = emojiInput.trim()
    if (!value) return

    const dataUrl = emojiToFavicon(value)
    if (!dataUrl) {
      iconMessage = '这个字符渲染不出来，换一个 emoji'
      return
    }
    iconMessage = ''
    form.favicon_url = dataUrl
    void syncForm()
  }

  function clearFavicon(): void {
    emojiInput = ''
    iconMessage = ''
    form.favicon_url = ''
    void syncForm()
  }
</script>

<fieldset id="settings-section-basic" class="group group-wide" disabled={saving}>
  <legend>站点信息</legend>
  <p class="group-desc">设置站点标题及其首页样式，并管理访问范围和访客首次打开页面时使用的主题模式。</p>

  <div class="form-grid base-grid">
    <label class="field field-title">
      <span>站点标题 <span class="req" aria-hidden="true">*</span></span>
      <input
        bind:value={form.site_title}
        type="text"
        placeholder="请输入站点标题"
        maxlength="80"
        required
        on:input={() => void syncForm()}
      />
    </label>

    <div class="field field-title-color">
      <span>首页标题颜色</span>
      <ColorAlphaInput
        bind:value={form.site_title_color}
        on:change={() => void syncForm()}
        placeholder="留空跟随主题文字色"
        inputLabel="首页标题颜色值"
        swatchTitle="选择首页标题颜色"
        alphaText="首页标题透明度"
      />
    </div>

    <div class="field field-title-size">
      <Slider
        label="首页标题字号"
        format="px"
        min={16}
        max={72}
        step={1}
        bind:value={form.site_title_font_size}
        on:input={() => void syncForm()}
      />
    </div>

    <div class="field-switch field-toggle">
      <span class="switch-copy">公开模式 <Tooltip text="开启后无需登录即可浏览；关闭后仅管理员登录可见。" /></span>
      <Switch
        checked={form.public_mode}
        ariaLabel="公开模式"
        on:change={(event) => { form.public_mode = event.detail; void syncForm() }}
      />
    </div>

    <div class="field-switch field-toggle" data-testid="browser-sync-setting">
      <span class="switch-copy">浏览器书签同步 <Tooltip text="开启后，浏览器扩展新增的书签会单向同步到「浏览器新增收藏」分类；不会删除或覆盖导航页现有书签。" /></span>
      <Switch
        checked={form.browser_sync_enabled}
        ariaLabel="浏览器书签同步"
        on:change={(event) => { form.browser_sync_enabled = event.detail; void syncForm() }}
      />
    </div>

    <div class="field field-theme">
      <span class="field-label">默认主题模式 <Tooltip text="设置新访客首次访问时的默认主题，访客仍可在首页手动切换。" /></span>
      <div class="segmented-control" role="radiogroup" aria-label="默认主题模式">
        {#each themeOptions as option (option.value)}
          <label class:active={form.theme === option.value}>
            <input
              type="radio"
              bind:group={form.theme}
              value={option.value}
              on:change={() => void syncForm()}
            />
            <span>{option.label}</span>
          </label>
        {/each}
      </div>
    </div>

  </div>

  <div class="settings-subsection external-resource-section">
    <h3>外部资源</h3>
    <label class="field field-image-host">
      <span>图床服务地址（可选） <Tooltip text="用于背景图、分类与书签图标的上传接口。留空则仅支持填写外链。" /></span>
      <input
        bind:value={form.image_host_url}
        type="url"
        placeholder="https://your-domain.com"
        on:input={() => void syncForm()}
      />
    </label>
  </div>

  <div class="settings-subsection favicon-section">
    <h3>站点图标</h3>
    <div class="field field-favicon">
      <span>浏览器标签页图标（可选） <Tooltip text="上传一张图，或直接输入一个 emoji。图片会在浏览器里缩到 64px 以内再保存，不占额外存储。留空使用内置图标。只影响浏览器标签页，手机主屏图标由 PWA manifest 决定。" /></span>

      <div class="favicon-row">
        {#if !previewFailed && form.favicon_url}
          <img
            class="favicon-preview"
            src={previewSrc}
            alt=""
            width="24"
            height="24"
            on:error={() => (previewFailed = true)}
          />
        {:else if !form.favicon_url}
          <img class="favicon-preview" src="/icon.png" alt="" width="24" height="24" />
        {:else}
          <span class="favicon-preview favicon-preview--failed" aria-hidden="true"></span>
        {/if}

        <label class="favicon-upload">
          上传图片
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            on:change={(event) => void handleFaviconFile(event)}
          />
        </label>

        <input
          class="favicon-emoji"
          bind:value={emojiInput}
          type="text"
          maxlength="8"
          placeholder="或输入 emoji"
          aria-label="用 emoji 作为站点图标"
          on:change={applyEmoji}
        />

        {#if form.favicon_url}
          <button type="button" class="favicon-clear" on:click={clearFavicon}>清除</button>
        {/if}
      </div>

      {#if inlineFavicon}
        <p class="favicon-note">已保存为内联图标（{inlineFaviconSize}），会跟设置一起备份和同步。</p>
      {:else}
        <input
          class="favicon-url"
          bind:value={form.favicon_url}
          type="text"
          placeholder="或填图片地址：https://example.com/icon.png"
          on:input={() => void syncForm()}
        />
      {/if}

      {#if iconMessage}
        <p class="favicon-note favicon-note--warn">{iconMessage}</p>
      {/if}
    </div>
  </div>
</fieldset>

<style>
  .field-title {
    grid-column: span 4;
  }

  .field-title-color,
  .field-title-size {
    grid-column: span 4;
  }

  .field-toggle,
  .field-theme {
    grid-column: span 6;
  }

  .field-switch {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border: 1px solid var(--sp-toggle-border);
    border-radius: 12px;
    padding: 13px 15px;
    background: var(--sp-toggle-bg);
  }

  .switch-copy {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--sp-label);
    font-size: 14px;
    font-weight: 600;
  }

  .req {
    color: var(--sp-warn, #dc2626);
  }

  .segmented-control {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .external-resource-section {
    border-top: 1px solid var(--sp-subsection-border);
    padding-top: 18px;
  }

  .field-image-host {
    max-width: 720px;
  }

  .favicon-section {
    border-top: 1px solid var(--sp-subsection-border);
    padding-top: 18px;
  }

  .field-favicon {
    max-width: 720px;
  }

  .favicon-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .favicon-preview {
    flex: none;
    width: 24px;
    height: 24px;
    object-fit: contain;
    border-radius: 5px;
  }

  .favicon-preview--failed {
    border: 1px dashed var(--sp-subsection-border);
    border-radius: 5px;
  }

  /* 上传键：外观跟旁边输入框一致，真正的 file input 藏起来。 */
  .favicon-upload {
    flex: none;
    display: inline-flex;
    align-items: center;
    padding: 7px 12px;
    border: 1px solid var(--sp-subsection-border);
    border-radius: 8px;
    background: var(--sp-control-bg, transparent);
    color: var(--sp-label);
    font-size: 13px;
    cursor: pointer;
    transition: border-color var(--transition-fast), color var(--transition-fast);
  }

  .favicon-upload:hover {
    color: var(--sp-value, var(--sp-label));
    border-color: var(--sp-border-strong, var(--sp-subsection-border));
  }

  .favicon-upload input {
    display: none;
  }

  .favicon-emoji {
    width: 116px;
    flex: none;
    text-align: center;
  }

  .favicon-clear {
    flex: none;
    padding: 7px 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--sp-muted, var(--sp-label));
    font-size: 13px;
    cursor: pointer;
  }

  .favicon-clear:hover {
    color: var(--sp-value, var(--sp-label));
    text-decoration: underline;
  }

  .favicon-url {
    width: 100%;
    margin-top: 8px;
  }

  .favicon-note {
    margin: 8px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--sp-muted, var(--sp-label));
  }

  .favicon-note--warn {
    color: var(--sp-warn, #dc2626);
  }

</style>
