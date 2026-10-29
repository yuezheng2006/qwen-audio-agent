import { createPortal } from 'react-dom'
import WaveformPlayer from '../audio-ui/WaveformPlayer.jsx'
import VoiceAvatar from '../VoiceAvatar.jsx'
import {
  CollapsibleContent,
  CollapsibleRoot,
  CollapsibleTrigger,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  HistoryList,
  Icon,
  ToggleGroupItem,
  ToggleGroupRoot,
} from '../ui/index.js'
import { formatHistoryTime, historyKindLabel } from './synthesis-history.js'

export default function HistoryRecords({
  overlay,
  open,
  onOpenChange,
  history,
  historyFilter,
  onFilterChange,
  onDownload,
  onToggleSaved,
  onView,
  onRetry,
  onDelete,
  busy = false,
  studioOpen,
  stashWhenClosed = true,
  variant = 'panel',
  search = '',
  onSearchChange,
}) {
  if (!studioOpen) return null
  const visible = history.filter(item => historyFilter !== 'saved' || item.saved)
  const heading = (
    <>
      <span><Icon name="history" size={16} /> 生成记录{history.length ? <small className="studio-history-count">{history.length}</small> : null}</span>
    </>
  )
  const renderItems = compact => (
    !visible.length ? (
      <div className="studio-history-empty">
        {historyFilter === 'saved'
          ? '还没有收藏，生成后可点击「收藏」保留标记。'
          : variant === 'gallery'
            ? '还没有播客作品。生成后会出现在这里，保存在本机，刷新后仍在。'
            : '生成的音频会显示在这里，可试听、查看、删除和重试。保存在本机，刷新后仍在。'}
      </div>
    ) : (
      <HistoryList items={visible}>
        {item => (
          <>
            <header className="studio-history-meta">
              <VoiceAvatar name={item.voice} className="voice-avatar studio-history-avatar" />
              <div className="studio-history-identity">
                <div className="studio-history-identity-row">
                  <strong>{item.voice}</strong>
                  <time dateTime={item.createdAt}>{formatHistoryTime(item.createdAt)}</time>
                </div>
                <small>{historyKindLabel(item)}</small>
              </div>
            </header>
            <p className="studio-history-excerpt">{item.text}</p>
            {compact ? null : <WaveformPlayer src={item.url} open={studioOpen} label="生成结果" className="studio-history-player" height={24} barWidth={2} barGap={3} />}
            <div className="studio-result-actions" role="toolbar" aria-label="记录操作">
              <div className="studio-history-actions-group">
                <button type="button" className="studio-icon-button studio-history-action" aria-label="查看" title="查看" onClick={() => onView(item)}>
                  <Icon name="file" size={16} />
                </button>
                <button type="button" className="studio-icon-button studio-history-action" aria-label="重试" title="重试" disabled={busy} onClick={() => onRetry(item)}>
                  <Icon name="refresh" size={16} />
                </button>
                <button type="button" className="studio-history-download studio-history-action" aria-label="下载音频" title="下载音频" onClick={() => onDownload(item.url, item.id)}>
                  <Icon name="download" size={16} /><span className="studio-download-label">下载</span>
                </button>
              </div>
              <div className="studio-history-actions-group">
                <button
                  type="button"
                  className="studio-icon-button studio-history-action"
                  aria-label={item.saved ? '取消收藏' : '收藏'}
                  title={item.saved ? '取消收藏' : '收藏'}
                  aria-pressed={Boolean(item.saved)}
                  onClick={() => onToggleSaved(item.id)}
                >
                  <Icon name={item.saved ? 'heartFill' : 'heart'} size={16} />
                </button>
                <button type="button" className="studio-icon-button studio-history-action studio-history-action--danger" aria-label="删除" title="删除" onClick={() => onDelete(item.id)}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </HistoryList>
    )
  )
  const renderTabs = () => (
    <ToggleGroupRoot
      className="studio-history-tabs"
      type="single"
      value={historyFilter}
      onValueChange={value => {
        if (value) onFilterChange(value)
      }}
    >
      <ToggleGroupItem value="all">全部</ToggleGroupItem>
      <ToggleGroupItem value="saved">已收藏</ToggleGroupItem>
    </ToggleGroupRoot>
  )
  const renderBody = () => (
    <>
      {renderTabs()}
      {renderItems(false)}
    </>
  )

  if (variant === 'gallery') {
    return (
      <section className="podcast-works studio-history-panel" aria-label="我的作品">
        <header className="podcast-works-heading">
          <h3>我的作品</h3>
          {renderTabs()}
          <label className="podcast-works-search">
            <Icon name="search" size={16} />
            <input
              value={search}
              onChange={event => onSearchChange?.(event.target.value)}
              placeholder="搜索你的项目"
              aria-label="搜索作品"
            />
          </label>
        </header>
        {renderItems(false)}
      </section>
    )
  }

  if (overlay) {
    return (
      <>
        {open || !stashWhenClosed ? null : createPortal(<div hidden data-studio-history-stash="true">{renderBody()}</div>, document.body)}
        <DialogRoot open={open} onOpenChange={onOpenChange}>
          <DialogPortal>
            <DialogOverlay />
            <DialogContent
              className="studio-history-dialog studio-history-drawer"
              onOpenAutoFocus={event => event.preventDefault()}
              onCloseAutoFocus={event => event.preventDefault()}
            >
              <div className="studio-history-dialog-heading">
                <div>
                  <DialogTitle>生成记录{history.length ? ` · ${history.length}` : ''}</DialogTitle>
                  <DialogDescription>保存在本机。每条记录可查看、删除和重新生成。</DialogDescription>
                </div>
                <DialogClose className="studio-icon-button studio-history-action" aria-label="关闭生成记录">
                  <Icon name="close" size={18} />
                </DialogClose>
              </div>
              {renderBody()}
            </DialogContent>
          </DialogPortal>
        </DialogRoot>
      </>
    )
  }

  return (
    <CollapsibleRoot
      className="studio-history-panel"
      open={open}
      onOpenChange={onOpenChange}
      data-state={open ? 'open' : 'closed'}
    >
      <CollapsibleTrigger className="studio-history-heading" aria-label="生成记录" title="生成记录">
        {heading}
      </CollapsibleTrigger>
      <CollapsibleContent forceMount hidden={!open} aria-hidden={!open}>
        {renderBody()}
      </CollapsibleContent>
    </CollapsibleRoot>
  )
}
