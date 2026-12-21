import { useState, useEffect, useRef } from 'react'
import {
  QrCode,
  Search,
  Package,
  Truck,
  MapPin,
  FlaskConical,
  FileText,
  CheckCircle2,
  AlertTriangle,
  ArrowRightLeft,
  Layers,
  Clock,
} from 'lucide-react'
import { apiRequest } from '../services/api'
import { getEslInfo } from '../utils/eslHelper'

export default function CheckoutQR() {
  const [toastMessage, setToastMessage] = useState(null)
  const triggerToast = (msg, type = 'success') => {
    setToastMessage({ msg, type })
    setTimeout(() => setToastMessage(null), 3200)
  }

  // Master data from backend
  const [products, setProducts] = useState([])
  const [grns, setGrns] = useState([])
  const [racks, setRacks] = useState([])
  const [qcRecords, setQcRecords] = useState([])
  const [movements, setMovements] = useState([])
  const [dispatches, setDispatches] = useState([])
  const [loadingData, setLoadingData] = useState(true)

  // Input & Lookup State
  const [scanInput, setScanInput] = useState('')
  const scanInputRef = useRef(null)
  const [lookupResult, setLookupResult] = useState(null)
  const [recentScans, setRecentScans] = useState([])

  // Load all warehouse records so QR/Barcode lookup has complete internal details
  useEffect(() => {
    const loadAllData = async () => {
      try {
        setLoadingData(true)
        const [prodRes, grnRes, rackRes, qcRes, moveRes, dispRes] = await Promise.allSettled([
          apiRequest('/product'),
          apiRequest('/grn'),
          apiRequest('/rack'),
          apiRequest('/qc'),
          apiRequest('/stock-movement'),
          apiRequest('/dispatch'),
        ])
        if (prodRes.status === 'fulfilled' && Array.isArray(prodRes.value)) setProducts(prodRes.value)
        if (grnRes.status === 'fulfilled' && Array.isArray(grnRes.value)) setGrns(grnRes.value)
        if (rackRes.status === 'fulfilled' && Array.isArray(rackRes.value)) setRacks(rackRes.value)
        if (qcRes.status === 'fulfilled' && Array.isArray(qcRes.value)) setQcRecords(qcRes.value)
        if (moveRes.status === 'fulfilled' && Array.isArray(moveRes.value)) setMovements(moveRes.value)
        if (dispRes.status === 'fulfilled' && Array.isArray(dispRes.value)) setDispatches(dispRes.value)
      } catch (err) {
        console.error('Error loading warehouse lookup data:', err)
      } finally {
        setLoadingData(false)
      }
    }
    loadAllData()
  }, [])

  // Parse multi-line QR payload or raw SKU/Batch/GRN/Location code and gather all internal details
  const resolveCodeDetails = (rawCode) => {
    const text = String(rawCode || '').trim()
    if (!text) return null

    // 1. Parse compact pipe format (SKU|GRN|BATCH) or key:value format
    const parsedMap = {}
    if (text.includes('|') && !text.includes(':')) {
      const parts = text.split('|').map((p) => p.trim()).filter(Boolean)
      if (parts[0]) parsedMap['sku'] = parts[0]
      if (parts[1]) parsedMap['grn no'] = parts[1]
      if (parts[2]) parsedMap['batch no'] = parts[2]
    } else if (text.includes('\n') || text.includes('|') || text.includes(':')) {
      text.split(/[\n|]+/).forEach((line) => {
        const idx = line.indexOf(':')
        if (idx > 0) {
          const k = line.slice(0, idx).trim().toLowerCase()
          const v = line.slice(idx + 1).trim()
          if (k && v) parsedMap[k] = v
        }
      })
    }

    const norm = (s) => String(s || '').trim().toLowerCase()
    const cleanAlnum = (s) => String(s || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()

    const qLower = norm(text)
    const qClean = cleanAlnum(text)
    const qLocClean = cleanAlnum(text.replace(/^LOC-/i, ''))

    const skuFromMap = parsedMap['sku'] || ''
    const batchFromMap = parsedMap['batch no'] || parsedMap['batch'] || ''
    const grnFromMap = parsedMap['grn no'] || parsedMap['grn'] || ''
    const prodFromMap = parsedMap['product'] || ''
    const locFromMap = parsedMap['location'] || parsedMap['bin'] || ''

    // Find matching Rack Cell if location/bin code
    let matchedRack = null
    let matchedCell = null
    for (const r of racks) {
      for (const c of r.cells || []) {
        const cCode = c.code || `${r.shadeCode}-${r.rackNumber}-R${c.row}-C${c.col}`
        if (
          norm(cCode) === qLower ||
          cleanAlnum(cCode) === qLocClean ||
          (locFromMap && cleanAlnum(cCode) === cleanAlnum(locFromMap))
        ) {
          matchedRack = r
          matchedCell = c
          break
        }
      }
      if (matchedCell) break
    }

    // Find matching GRN & Material line
    let matchedGrn = null
    let matchedMaterial = null
    for (const g of grns) {
      if (
        (grnFromMap && norm(g.grnNo) === norm(grnFromMap)) ||
        norm(g.grnNo) === qLower
      ) {
        matchedGrn = g
        matchedMaterial =
          (g.materials || []).find(
            (m) =>
              (skuFromMap && norm(m.sku) === norm(skuFromMap)) ||
              (batchFromMap && norm(m.batchNo) === norm(batchFromMap))
          ) || g.materials?.[0] || null
        break
      }

      for (const m of g.materials || []) {
        const matchSku = (skuFromMap && norm(m.sku) === norm(skuFromMap)) || norm(m.sku) === qLower
        const matchBatch = (batchFromMap && norm(m.batchNo) === norm(batchFromMap)) || norm(m.batchNo) === qLower
        const matchLoc =
          (m.location && (norm(m.location) === qLower || cleanAlnum(m.location).startsWith(qLocClean))) ||
          (matchedCell && m.location && cleanAlnum(m.location).includes(cleanAlnum(matchedCell.code || '')))
        const matchCellBatch = matchedCell?.batchNo && norm(m.batchNo) === norm(matchedCell.batchNo)

        if (matchSku || matchBatch || matchLoc || matchCellBatch) {
          matchedGrn = g
          matchedMaterial = m
          break
        }
      }
      if (matchedGrn) break
    }

    // Find matching Product from catalog
    const matchedProduct =
      products.find(
        (p) =>
          (skuFromMap && norm(p.sku) === norm(skuFromMap)) ||
          norm(p.sku) === qLower ||
          (prodFromMap && norm(p.name) === norm(prodFromMap)) ||
          (matchedMaterial?.sku && norm(p.sku) === norm(matchedMaterial.sku)) ||
          (matchedMaterial?.productName && norm(p.name) === norm(matchedMaterial.productName)) ||
          (matchedCell?.productName && norm(p.name) === norm(matchedCell.productName)) ||
          norm(p.name) === qLower ||
          (qClean.length >= 4 && cleanAlnum(p.sku) === qClean)
      ) || null

    const finalSku = matchedMaterial?.sku || matchedProduct?.sku || skuFromMap || ''
    const finalBatch = matchedMaterial?.batchNo || matchedCell?.batchNo || batchFromMap || ''
    const finalName =
      matchedMaterial?.productName ||
      matchedMaterial?.name ||
      matchedProduct?.name ||
      matchedCell?.productName ||
      prodFromMap ||
      ''
    const finalLocation =
      matchedMaterial?.location ||
      (matchedCell ? matchedCell.code || `${matchedRack?.shadeCode}-${matchedRack?.rackNumber}-R${matchedCell.row}-C${matchedCell.col}` : '') ||
      locFromMap ||
      ''

    // Resolve matchedCell from matchedMaterial.location (stripping -Ground/-Middle/-Upper) or batch/product if not matched by raw code
    if (!matchedCell && (finalLocation || finalBatch || matchedProduct?._id)) {
      const baseLocClean = cleanAlnum(finalLocation.replace(/-(ground|middle|upper|lower)$/i, ''))
      for (const r of racks) {
        for (const c of r.cells || []) {
          const cCode = c.code || `${r.shadeCode}-${r.rackNumber}-R${c.row}-C${c.col}`
          if (
            (baseLocClean && cleanAlnum(cCode) === baseLocClean) ||
            (finalBatch && c.batchNo && norm(c.batchNo) === norm(finalBatch)) ||
            (matchedProduct?._id && c.productId && String(c.productId) === String(matchedProduct._id) && Number(c.currentStock) > 0)
          ) {
            matchedRack = r
            matchedCell = c
            break
          }
        }
        if (matchedCell) break
      }
    }

    // Find matching QC / Lab Test record
    const matchedQc =
      qcRecords.find(
        (q) =>
          (finalBatch && norm(q.batchNo) === norm(finalBatch)) ||
          (matchedGrn?.grnNo && norm(q.grnNo) === norm(matchedGrn.grnNo) && (!finalSku || norm(q.sku) === norm(finalSku))) ||
          (finalSku && norm(q.sku) === norm(finalSku))
      ) || null

    // Related Stock Movements
    const relatedMovements = movements.filter(
      (mv) =>
        (finalBatch && norm(mv.batchNo) === norm(finalBatch)) ||
        (finalSku && norm(mv.sku) === norm(finalSku)) ||
        (finalName && norm(mv.productName) === norm(finalName)) ||
        (finalLocation && (norm(mv.fromLocation) === norm(finalLocation) || norm(mv.toLocation) === norm(finalLocation)))
    )

    // Related Dispatches
    const relatedDispatches = dispatches.filter((d) => {
      if (finalSku && norm(d.sku) === norm(finalSku)) return true
      if (finalName && norm(d.productName) === norm(finalName)) return true
      if (Array.isArray(d.items)) {
        return d.items.some(
          (it) =>
            (finalSku && norm(it.sku) === norm(finalSku)) ||
            (finalName && norm(it.productName) === norm(finalName))
        )
      }
      return false
    })

    const foundAny = Boolean(
      matchedProduct || matchedGrn || matchedCell || matchedQc
    )

    const expDate = matchedMaterial?.expiryDate || parsedMap['expiry date'] || parsedMap['expiry'] || ''
    const mfgDate = matchedMaterial?.mfgDate || parsedMap['mfg date'] || ''
    const eslInfo = expDate ? getEslInfo({ productName: finalName, expiryDate: expDate }) : null

    return {
      rawCode: text,
      foundAny,
      productName: finalName || 'Unknown / Unregistered Code',
      sku: finalSku || '—',
      category: matchedProduct?.category || '—',
      outerPackaging: matchedMaterial?.maxUnit || matchedProduct?.outerPackaging || 'Unit',
      baseUnit: matchedMaterial?.minUnit || matchedProduct?.baseUnit || 'Kg',
      packSize: matchedMaterial?.conversionRatio || matchedProduct?.packSize || 1,
      packageQty: matchedMaterial?.packageQty ?? parsedMap['quantity'] ?? '—',
      totalBaseQty: matchedMaterial?.totalBaseQty ?? matchedCell?.currentStock ?? matchedProduct?.currentStock ?? '—',
      catalogStock: matchedProduct?.currentStock ?? '—',
      grnNo: matchedGrn?.grnNo || parsedMap['grn no'] || '—',
      poNo: matchedGrn?.poNo || '—',
      supplier: matchedGrn?.supplier || '—',
      vehicleNo: matchedGrn?.vehicleNo || '—',
      receivedBy: matchedGrn?.receivedBy || '—',
      inwardDate: matchedGrn?.createdAt || matchedGrn?.dateTime || null,
      labTestRequired:
        matchedMaterial?.labTestRequirement === 'needed' || matchedMaterial?.labTestRequired === true
          ? 'Needed'
          : matchedMaterial?.labTestRequirement === 'not_needed' || matchedMaterial?.labTestRequired === false
          ? 'Not Needed'
          : '—',
      batchNo: finalBatch || '—',
      mfgDate: mfgDate || '—',
      expiryDate: expDate || '—',
      eslText: eslInfo?.eslText || '—',
      shade: matchedGrn?.shade || matchedRack?.shadeCode || matchedProduct?.storageZone || parsedMap['storage zone'] || '—',
      location: finalLocation || 'Not Allocated (At Dock)',
      putAwayStatus: matchedMaterial?.putAwayStatus || (matchedCell ? 'Allocated' : 'Pending'),
      putAwayAt: matchedMaterial?.putAwayAt || null,
      cellStatus: matchedCell?.status || (matchedMaterial?.putAwayStatus === 'Completed' ? 'Occupied' : 'Pending Put-in'),
      cellStock:
        matchedCell?.currentStock !== undefined && matchedCell?.currentStock !== null
          ? `${matchedCell.currentStock} ${matchedMaterial?.minUnit || matchedProduct?.baseUnit || 'Units'}`
          : matchedMaterial?.totalBaseQty !== undefined && matchedMaterial?.putAwayStatus === 'Completed'
          ? `${matchedMaterial.totalBaseQty} ${matchedMaterial?.minUnit || matchedProduct?.baseUnit || 'Units'}`
          : matchedMaterial?.totalBaseQty !== undefined
          ? `${matchedMaterial.totalBaseQty} ${matchedMaterial?.minUnit || matchedProduct?.baseUnit || 'Units'} (At Dock)`
          : '0',
      qcStatus:
        matchedQc?.status ||
        (matchedMaterial?.labTestRequirement === 'not_needed' || matchedMaterial?.labTestRequired === false
          ? 'Lab Not Needed'
          : 'Pending / Not Tested'),
      qcInspector: matchedQc?.inspector || '—',
      qcDate: matchedQc?.testDate || matchedQc?.createdAt || null,
      relatedMovements,
      relatedDispatches,
      parsedFields: parsedMap,
    }
  }

  const handleLookup = (codeToLookup = scanInput) => {
    const code = String(codeToLookup || '').trim()
    if (!code) {
      triggerToast('Please scan a QR/Barcode or enter a code first.', 'error')
      return
    }
    const details = resolveCodeDetails(code)
    setLookupResult(details)
    setScanInput('')
    setTimeout(() => scanInputRef.current?.focus(), 20)
    if (details.foundAny) {
      setRecentScans((prev) => {
        const filtered = prev.filter((item) => item.rawCode !== code)
        return [{ ...details, scannedAt: new Date().toLocaleTimeString() }, ...filtered].slice(0, 10)
      })
    }
    if (details?.foundAny) {
      triggerToast(`Loaded details for ${details.productName}`)
    } else {
      triggerToast('Product Not Available', 'error')
    }
  }

  // Zero-click global hardware QR/Barcode scanner listener (works anywhere on page without clicking input or button)
  const handleLookupRef = useRef(handleLookup)
  handleLookupRef.current = handleLookup
  const scanBufferRef = useRef('')
  const lastKeyTimeRef = useRef(0)
  const autoScanTimerRef = useRef(null)
  const isFastBurstRef = useRef(false)

  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      const active = document.activeElement
      const isOtherInput =
        active &&
        active !== scanInputRef.current &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable)
      if (isOtherInput) return

      const now = Date.now()
      const gap = now - lastKeyTimeRef.current
      lastKeyTimeRef.current = now

      if (e.key === 'Enter') {
        if (active !== scanInputRef.current && scanBufferRef.current.trim().length >= 2) {
          e.preventDefault()
          clearTimeout(autoScanTimerRef.current)
          const code = scanBufferRef.current.trim()
          scanBufferRef.current = ''
          isFastBurstRef.current = false
          handleLookupRef.current(code)
        }
        return
      }

      if (e.key.length === 1) {
        if (gap < 80 && gap > 0) {
          isFastBurstRef.current = true
        } else if (gap > 350) {
          isFastBurstRef.current = false
          if (active !== scanInputRef.current) {
            scanBufferRef.current = ''
          }
        }

        if (active !== scanInputRef.current) {
          e.preventDefault()
          scanBufferRef.current += e.key
          setScanInput(scanBufferRef.current)
          scanInputRef.current?.focus()
        } else {
          scanBufferRef.current = (scanInputRef.current?.value || '') + e.key
        }

        clearTimeout(autoScanTimerRef.current)
        if (isFastBurstRef.current && scanBufferRef.current.trim().length >= 4) {
          autoScanTimerRef.current = setTimeout(() => {
            const code = (active === scanInputRef.current ? scanInputRef.current?.value : scanBufferRef.current) || ''
            if (code.trim().length >= 4) {
              scanBufferRef.current = ''
              isFastBurstRef.current = false
              handleLookupRef.current(code.trim())
            }
          }, 220)
        }
      }
    }

    window.addEventListener('keydown', onGlobalKeyDown)
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown)
      clearTimeout(autoScanTimerRef.current)
    }
  }, [])

  return (
    <div className="space-y-5 pb-12">
      {/* Toast */}
      {toastMessage && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold border ${
            toastMessage.type === 'error'
              ? 'bg-rose-900 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toastMessage.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toastMessage.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">QR / Barcode Scan &amp; Details</h1>
            <p className="text-xs text-slate-500">
              Scan QR/Barcode or enter code in the box below and click View Details to inspect complete internal data.
            </p>
          </div>
        </div>
        <div className="text-xs font-semibold text-slate-500">
          {loadingData ? 'Syncing warehouse data...' : `${products.length} Products • ${grns.length} GRNs Loaded`}
        </div>
      </div>

      {/* Input Box + Lookup Button */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/80">
        <label className="block text-xs font-bold text-slate-700 mb-2">
          Scanned QR / Barcode Value (SKU, Batch No, GRN No, Bin Code, or QR Text)
        </label>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleLookup(scanInput)
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              ref={scanInputRef}
              type="text"
              autoFocus
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan QR / Barcode here or type SKU / Batch / GRN / Bin Code..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Search className="w-4 h-4" />
            <span>View Details</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setScanInput('')
              setLookupResult(null)
              scanBufferRef.current = ''
              setTimeout(() => scanInputRef.current?.focus(), 10)
            }}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <QrCode className="w-4 h-4 text-indigo-600" />
            <span>New Scan</span>
          </button>
        </form>
      </div>

      {/* Main Layout: Recent Scans + Full Internal Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Recent Scans (only shown when scans exist) */}
        {recentScans.length > 0 && (
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 space-y-2">
              <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-indigo-600" />
                <span>Recent Scanned Codes</span>
              </h3>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {recentScans.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setScanInput(item.rawCode)
                      setLookupResult(item)
                    }}
                    className="w-full text-left p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                      <span className="truncate">{item.productName}</span>
                      <span className="text-[10px] text-slate-400 font-normal shrink-0 ml-2">{item.scannedAt}</span>
                    </div>
                    <div className="text-[11px] font-mono text-indigo-600 truncate mt-0.5">
                      {item.sku !== '—' ? item.sku : item.rawCode}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Right: Whole Internal Details */}
        <div className={recentScans.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12'}>
          {!lookupResult ? (
            <div className="bg-white rounded-2xl p-10 shadow-xs border border-slate-200/80 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mx-auto">
                <QrCode className="w-6 h-6 text-indigo-600" />
              </div>
              <h2 className="text-sm font-bold text-slate-800">No Code Scanned Yet</h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Scan a QR / Barcode using a barcode gun, or enter any SKU, Batch No, GRN No, or Bin Code in the input box and click <strong>View Details</strong>.
              </p>
            </div>
          ) : !lookupResult.foundAny ? (
            <div className="bg-white rounded-2xl p-10 shadow-xs border border-rose-200 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6 text-rose-600" />
              </div>
              <h2 className="text-base font-extrabold text-rose-700">Product Not Available</h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Scanned code <span className="font-mono font-bold text-slate-700">{lookupResult.rawCode}</span> does not match any available product, GRN, or bin in the database.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 space-y-5">
              {/* Top Summary */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-extrabold text-slate-900">{lookupResult.productName}</h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        lookupResult.foundAny
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {lookupResult.foundAny ? 'Verified Record Found' : 'Unregistered Code'}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 mt-1">
                    SKU: <strong className="text-slate-800">{lookupResult.sku}</strong> • Batch:{' '}
                    <strong className="text-slate-800">{lookupResult.batchNo}</strong> • GRN:{' '}
                    <strong className="text-indigo-700">{lookupResult.grnNo}</strong>
                  </div>
                </div>
              </div>

              {/* Detail Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* Product & Packaging */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <h3 className="font-bold text-slate-800 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                    <Package className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Product &amp; Stock Details</span>
                  </h3>
                  <div className="flex justify-between"><span className="text-slate-500">Product Name:</span><span className="font-bold text-slate-800">{lookupResult.productName}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">SKU:</span><span className="font-mono font-bold text-slate-800">{lookupResult.sku}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Category:</span><span className="font-semibold text-slate-700">{lookupResult.category}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Packaging:</span><span className="font-semibold text-slate-700">1 {lookupResult.outerPackaging} = {lookupResult.packSize} {lookupResult.baseUnit}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Inward / Bin Qty:</span><span className="font-bold text-emerald-700">{lookupResult.totalBaseQty} {lookupResult.baseUnit} ({lookupResult.packageQty} {lookupResult.outerPackaging})</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Catalog Stock:</span><span className="font-bold text-slate-800">{lookupResult.catalogStock} {lookupResult.baseUnit}</span></div>
                </div>

                {/* Warehouse Location */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <h3 className="font-bold text-slate-800 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                    <MapPin className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Warehouse Location</span>
                  </h3>
                  <div className="flex justify-between"><span className="text-slate-500">Assigned Shed:</span><span className="font-bold text-slate-800">{lookupResult.shade}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Bin / Cell Code:</span><span className="font-mono font-bold text-indigo-700">{lookupResult.location}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Put-in Status:</span><span className="font-bold text-slate-800">{lookupResult.putAwayStatus}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Cell Status:</span><span className="font-semibold text-slate-700">{lookupResult.cellStatus}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Cell Stock:</span><span className="font-bold text-slate-800">{lookupResult.cellStock}</span></div>
                </div>

                {/* GRN & Inward Info */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <h3 className="font-bold text-slate-800 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                    <Truck className="w-3.5 h-3.5 text-indigo-600" />
                    <span>GRN &amp; Inward Details</span>
                  </h3>
                  <div className="flex justify-between"><span className="text-slate-500">GRN Number:</span><span className="font-mono font-bold text-indigo-700">{lookupResult.grnNo}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">PO / Indent No:</span><span className="font-semibold text-slate-800">{lookupResult.poNo}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Supplier / Vendor:</span><span className="font-bold text-slate-800">{lookupResult.supplier}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Vehicle No:</span><span className="font-mono font-semibold text-slate-700">{lookupResult.vehicleNo}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Receiving Officer:</span><span className="font-semibold text-slate-700">{lookupResult.receivedBy}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Inward Date:</span><span className="font-semibold text-slate-700">{lookupResult.inwardDate ? new Date(lookupResult.inwardDate).toLocaleString() : '—'}</span></div>
                </div>

                {/* Dates, Shelf Life & Lab QC */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <h3 className="font-bold text-slate-800 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                    <FlaskConical className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Batch, Expiry &amp; Lab QC</span>
                  </h3>
                  <div className="flex justify-between"><span className="text-slate-500">Batch Number:</span><span className="font-mono font-bold text-slate-800">{lookupResult.batchNo}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Mfg Date:</span><span className="font-semibold text-slate-800">{lookupResult.mfgDate}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Expiry Date:</span><span className="font-bold text-rose-700">{lookupResult.expiryDate}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Shelf Life (ESL):</span><span className="font-bold text-indigo-700">{lookupResult.eslText}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Lab Test Needed:</span><span className="font-semibold text-slate-800">{lookupResult.labTestRequired}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Lab QC Status:</span><span className="font-bold text-emerald-700">{lookupResult.qcStatus}</span></div>
                </div>
              </div>

              {/* Related Movements & Dispatches */}
              {(lookupResult.relatedMovements.length > 0 || lookupResult.relatedDispatches.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {lookupResult.relatedMovements.length > 0 && (
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                      <h3 className="font-bold text-slate-800 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                        <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Stock Movements ({lookupResult.relatedMovements.length})</span>
                      </h3>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {lookupResult.relatedMovements.slice(0, 5).map((mv, i) => (
                          <div key={i} className="p-2 rounded-lg bg-white border border-slate-200 flex justify-between gap-2">
                            <span className="font-mono text-[11px] text-slate-700">
                              {mv.fromLocation} → {mv.toLocation}
                            </span>
                            <span className="font-bold text-indigo-700 shrink-0">{mv.quantity} {mv.unit}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {lookupResult.relatedDispatches.length > 0 && (
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                      <h3 className="font-bold text-slate-800 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                        <Layers className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Outward Dispatches ({lookupResult.relatedDispatches.length})</span>
                      </h3>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {lookupResult.relatedDispatches.slice(0, 5).map((d, i) => (
                          <div key={i} className="p-2 rounded-lg bg-white border border-slate-200 flex justify-between gap-2">
                            <span className="font-mono text-[11px] text-slate-700">
                              {d.dispatchNo} • {d.customerUnit}
                            </span>
                            <span className="font-bold text-emerald-700 shrink-0">{d.status}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Raw Scanned Payload */}
              <div className="bg-slate-900 text-slate-200 p-3.5 rounded-xl text-[11px] font-mono">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1.5">
                  <FileText className="w-3 h-3" />
                  <span>Raw Scanned QR / Barcode Data</span>
                </div>
                <pre className="whitespace-pre-wrap break-all">{lookupResult.rawCode}</pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
