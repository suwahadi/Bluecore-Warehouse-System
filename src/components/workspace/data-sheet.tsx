'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Maximize2, Search, type LucideIcon } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { clampWidth, fitWidths, headingMinWidth, nextSort, pinRows, readStored, sortRows, writeStored, type SheetSort } from './data-sheet-logic'
import './data-sheet.css'

const MEASURE_SLACK_PX = 2

const px = (value: string): number => Number.parseFloat(value) || 0

const headingMinimum = (head: HTMLTableCellElement | null | undefined): number => {
  const context = document.createElement('canvas').getContext('2d')
  if (!head || !context) return 0
  const style = getComputedStyle(head)
  const sort = head.querySelector<HTMLElement>('.picking-th-sort')
  const icon = sort?.querySelector('svg')
  const iconSpace = sort && icon ? icon.getBoundingClientRect().width + px(getComputedStyle(sort).columnGap) : 0
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  const chrome = px(style.paddingLeft) + px(style.paddingRight) + px(style.borderLeftWidth) + px(style.borderRightWidth) + iconSpace + MEASURE_SLACK_PX
  return headingMinWidth(head.textContent ?? '', word => context.measureText(word).width, chrome)
}

export type SheetColumn<T> = {
  key: string
  label: string
  width: number
  sortValue?: (row: T) => string | number
  cell: (row: T) => ReactNode
  numeric?: boolean
  cellClass?: (row: T) => string | undefined
}

export type DataSheetProps<T> = {
  title: string
  icon: LucideIcon
  unit: string
  columns: SheetColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  searchPlaceholder?: string
  searchText?: (row: T) => string
  emptyText: string
  initialSort?: SheetSort
  tools?: ReactNode
  filter?: (row: T) => boolean
  className?: string
  widthKey?: string
  actions?: ReactNode
  expandable?: boolean
  chips?: ReactNode
  pinFirst?: (row: T) => boolean
  rowClass?: (row: T) => string | undefined
  headerActions?: (visible: T[]) => ReactNode
  initialQuery?: string
  searchNote?: (query: string) => ReactNode
  fill?: boolean
}

export function DataSheet<T>(props: DataSheetProps<T>) {
  const [expanded, setExpanded] = useState(false)
  if (!props.expandable) return <SheetFrame {...props} />
  return (
    <>
      <SheetFrame {...props} onExpand={() => setExpanded(true)} />
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="picking-expand-dialog" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{`${props.title} · semua data`}</DialogTitle>
          <SheetFrame {...props} headerActions={undefined} fill={false} widthKey={props.widthKey ? `${props.widthKey}-besar` : undefined} />
        </DialogContent>
      </Dialog>
    </>
  )
}

function SheetFrame<T>({
  title,
  icon: Icon,
  unit,
  columns,
  rows,
  rowKey,
  searchPlaceholder,
  searchText,
  emptyText,
  initialSort = null,
  tools,
  filter,
  className = '',
  widthKey,
  actions,
  chips,
  pinFirst,
  rowClass,
  headerActions,
  initialQuery = '',
  searchNote,
  fill = false,
  onExpand,
}: DataSheetProps<T> & { onExpand?: () => void }) {
  const [query, setQuery] = useState(initialQuery)
  const [sort, setSort] = useState<SheetSort>(initialSort)
  const [widths, setWidths] = useState(() => columns.map(column => column.width))
  const [minimums, setMinimums] = useState<number[]>([])
  const tableRef = useRef<HTMLTableElement>(null)
  const colRefs = useRef<Array<HTMLTableColElement | null>>([])
  const headRefs = useRef<Array<HTMLTableCellElement | null>>([])
  const widthsLoaded = useRef(false)
  const headingKey = columns.map(column => column.label).join('\n')
  const shownWidths = useMemo(() => fitWidths(widths, minimums), [widths, minimums])

  useEffect(() => {
    if (!widthKey) return
    const stored = readStored(widthKey)
    if (Array.isArray(stored) && stored.length === columns.length && stored.every(value => typeof value === 'number')) setWidths(stored.map(clampWidth))
    widthsLoaded.current = true
  }, [widthKey, columns.length])

  useEffect(() => {
    if (widthKey && widthsLoaded.current) writeStored(widthKey, widths)
  }, [widthKey, widths])

  useEffect(() => {
    let active = true
    void document.fonts.ready.then(() => {
      if (active) setMinimums(headingKey.split('\n').map((_, index) => headingMinimum(headRefs.current[index])))
    })
    return () => {
      active = false
    }
  }, [headingKey])

  useLayoutEffect(() => {
    tableRef.current?.style.setProperty('--table-w', `${shownWidths.reduce((total, width) => total + width, 0)}px`)
    shownWidths.forEach((width, index) => colRefs.current[index]?.style.setProperty('--col-w', `${width}px`))
  }, [shownWidths])

  const searched = query.trim()
  const needle = searched.toLowerCase()
  const filtered = useMemo(() => rows.filter(row => (filter ? filter(row) : true)), [rows, filter])
  const visible = useMemo(() => {
    const matching = needle && searchText ? filtered.filter(row => searchText(row).toLowerCase().includes(needle)) : filtered
    const column = columns.find(item => item.key === sort?.key)
    return pinRows(column?.sortValue && sort ? sortRows(matching, column.sortValue, sort.direction) : matching, pinFirst)
  }, [filtered, needle, searchText, columns, sort, pinFirst])

  const setWidth = (index: number, width: number) => setWidths(current => current.map((value, at) => (at === index ? Math.max(clampWidth(width), minimums[index] ?? 0) : value)))
  const resetWidth = (index: number) => setWidth(index, columns[index]?.width ?? 120)

  const startResize = (index: number) => (event: PointerEvent<HTMLSpanElement>) => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = shownWidths[index] ?? 120
    const move = (moveEvent: globalThis.PointerEvent) => setWidth(index, startWidth + moveEvent.clientX - startX)
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
  }

  const resizeByKey = (index: number) => (event: KeyboardEvent<HTMLSpanElement>) => {
    const width = shownWidths[index] ?? 120
    if (event.key === 'ArrowLeft') setWidth(index, width - 16)
    else if (event.key === 'ArrowRight') setWidth(index, width + 16)
    else if (event.key === 'Home') resetWidth(index)
    else return
    event.preventDefault()
  }

  return (
    <div className={`sa-table ${className}${fill ? ' is-fill' : ''}`}>
      <div className="stock-order-database resi-db sheet-table">
        <div className="picking-sheets resi-db-sheets">
          <section className="picking-sheet resi-sheet" aria-label={title}>
            <header>
              <h2>
                <Icon size={18} aria-hidden="true" />
                {title} <span className="resi-db-count">{`${filtered.length} ${unit}`}</span>
              </h2>
              {(headerActions || onExpand) && (
                <div className="picking-head-actions">
                  {headerActions?.(visible)}
                  {onExpand && (
                    <button type="button" className="picking-expand" aria-haspopup="dialog" title={`Tampilkan semua ${title}`} onClick={onExpand}>
                      <Maximize2 size={16} aria-hidden="true" />
                      <span>Expand</span>
                    </button>
                  )}
                </div>
              )}
            </header>
            {(searchText || tools) && (
              <div className="resi-db-tools">
                {searchText && searchPlaceholder && (
                  <label className="resi-db-search">
                    <Search size={16} aria-hidden="true" />
                    <span className="sr-only">{searchPlaceholder}</span>
                    <input placeholder={searchPlaceholder} value={query} onChange={event => setQuery(event.target.value)} />
                  </label>
                )}
                {tools}
              </div>
            )}
            {chips}
            {searched && searchNote?.(searched)}
            <div className="picking-grid-scroll is-scrollable" tabIndex={0} role="region" aria-label={`${title}, gulir untuk melihat semua kolom dan baris`}>
              <table className="is-resizable" ref={tableRef}>
                <colgroup>
                  {columns.map((column, index) => (
                    <col
                      key={column.key}
                      ref={element => {
                        colRefs.current[index] = element
                      }}
                    />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    {columns.map((column, index) => {
                      const active = sort?.key === column.key
                      const SortIcon = !active ? ArrowUpDown : sort?.direction === 'asc' ? ArrowUp : ArrowDown
                      return (
                        <th
                          key={column.key}
                          ref={element => {
                            headRefs.current[index] = element
                          }}
                          scope="col"
                          className={column.numeric ? 'sheet-num' : undefined}
                          aria-sort={column.sortValue ? (active ? (sort?.direction === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}>
                          {column.sortValue ? (
                            <button type="button" className={`picking-th-sort ${active ? 'is-active' : ''}`} title={`Urutkan menurut ${column.label}`} onClick={() => setSort(current => nextSort(current, column.key))}>
                              {column.label}
                              <SortIcon size={14} aria-hidden="true" />
                            </button>
                          ) : (
                            <span className="sheet-th-label">{column.label}</span>
                          )}
                          <span
                            role="separator"
                            aria-orientation="vertical"
                            aria-label={`Ubah lebar kolom ${column.label} (panah kiri/kanan)`}
                            aria-valuenow={shownWidths[index]}
                            tabIndex={0}
                            className="col-resizer"
                            title="Geser untuk mengubah lebar kolom · klik dua kali untuk ukuran awal"
                            onPointerDown={startResize(index)}
                            onDoubleClick={() => resetWidth(index)}
                            onKeyDown={resizeByKey(index)}
                          />
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {visible.map(row => (
                    <tr key={rowKey(row)} className={rowClass?.(row)}>
                      {columns.map(column => (
                        <td key={column.key} className={[column.numeric ? 'sheet-num' : '', column.cellClass?.(row) ?? ''].join(' ').trim() || undefined}>
                          {column.cell(row)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {visible.length === 0 && (
                <div className="picking-empty">
                  <strong>{needle ? 'Tidak ada baris untuk pencarian ini' : emptyText}</strong>
                  {needle && (
                    <button type="button" onClick={() => setQuery('')}>
                      Hapus pencarian
                    </button>
                  )}
                </div>
              )}
            </div>
            <footer>
              <span className="picking-foot-count">{`${visible.length} dari ${filtered.length} ${unit}`}</span>
              <span className="picking-foot-actions">
                {actions}
                <button type="button" className="picking-show-all picking-col-reset" title="Kembalikan lebar semua kolom ke ukuran awal" onClick={() => setWidths(columns.map(column => column.width))}>
                  Kembali ke default
                </button>
              </span>
            </footer>
          </section>
        </div>
      </div>
    </div>
  )
}
