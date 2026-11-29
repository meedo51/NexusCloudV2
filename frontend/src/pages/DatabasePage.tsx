import { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  FiDatabase, FiTable, FiPlay, FiBarChart2, FiDownload, FiPlus,
  FiSearch, FiFilter, FiEdit2, FiTrash2, FiRefreshCw, FiCheck, FiX,
  FiPieChart, FiTrendingUp, FiUpload
} from 'react-icons/fi';
import {
  BarChart, Bar, LineChart, Line, AreaChart, Area, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import toast from 'react-hot-toast';
import { filesApi } from '../services/api';
import { FileItem } from '../types';

interface DataRow {
  [key: string]: any;
}

const DEFAULT_SAMPLE_CSV = `id,name,department,sales,growth_percent,quarter
1,Alice Johnson,Engineering,14200,12.5,Q1
2,Bob Smith,Marketing,9800,8.2,Q1
3,Charlie Davis,Sales,24500,18.9,Q1
4,Diana Prince,Engineering,16300,14.1,Q2
5,Evan Wright,Marketing,11200,9.5,Q2
6,Fiona Gallagher,Sales,31000,22.4,Q2
7,George Clark,Product,8900,5.6,Q2
8,Hannah Abbott,Sales,28900,19.3,Q3`;

const CHART_COLORS = ['#00F0FF', '#A78BFA', '#F472B6', '#FBBF24', '#34D399', '#60A5FA'];

export default function DatabasePage() {
  const [activeTab, setActiveTab] = useState<'grid' | 'sql' | 'charts'>('grid');
  const [dataFiles, setDataFiles] = useState<FileItem[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string>('sample');
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<DataRow[]>([]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortCol, setSortCol] = useState<string>('');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [editingCell, setEditingCell] = useState<{ rowIdx: number; col: string } | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const workerRef = useRef<Worker | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // SQL Console
  const [sqlQuery, setSqlQuery] = useState('SELECT department, SUM(sales) as total_sales FROM table GROUP BY department');
  const [sqlResults, setSqlResults] = useState<any[] | null>(null);

  // Chart Builder State
  const [chartType, setChartType] = useState<'bar' | 'line' | 'area' | 'pie'>('bar');
  const [xAxisCol, setXAxisCol] = useState<string>('name');
  const [metricCol, setMetricCol] = useState<string>('sales');

  useEffect(() => {
    loadDataFiles();

    // Instantiate custom DataStudio Web Worker (isolates PapaParse from main thread)
    const worker = new Worker(new URL('../workers/dataStudio.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (e: MessageEvent) => {
      setIsProcessing(false);
      const { data, errors, meta } = e.data || {};

      if (errors && errors.length > 0 && (!data || data.length === 0)) {
        toast.error(`Parser error: ${errors[0]?.message || 'Failed to parse dataset'}`);
        return;
      }

      if (Array.isArray(data) && data.length > 0) {
        const detectedCols: string[] = (meta?.fields && meta.fields.length > 0)
          ? meta.fields
          : Object.keys(data[0]).filter(k => k !== '__id');

        const mappedRows: DataRow[] = data.map((r: any, idx: number) => ({
          __id: idx,
          ...r,
        }));

        setColumns(detectedCols);
        setRows(mappedRows);
        setCurrentPage(1);

        if (detectedCols.length > 0) {
          setXAxisCol(detectedCols[1] || detectedCols[0]);
          setMetricCol(
            detectedCols.find(c => typeof mappedRows[0]?.[c] === 'number') || detectedCols[0]
          );
        }
        toast.success(`Loaded ${mappedRows.length} records`);
      } else {
        setColumns([]);
        setRows([]);
        toast('Dataset contains no records', { icon: 'ℹ️' });
      }
    };

    worker.onerror = (err) => {
      setIsProcessing(false);
      console.error('[DataStudio Worker] Error:', err);
      toast.error('Worker failed to process dataset');
    };

    // Load initial sample dataset via the worker
    setIsProcessing(true);
    worker.postMessage(new Blob([DEFAULT_SAMPLE_CSV], { type: 'text/csv' }));

    return () => {
      worker.terminate();
    };
  }, []);

  const loadDataFiles = async () => {
    try {
      const allFiles = await filesApi.list({ sortBy: 'name', sortOrder: 'asc' });
      const csvOrJson = allFiles.filter(f => !f.isFolder && (f.name.endsWith('.csv') || f.name.endsWith('.json') || f.mimeType.includes('csv') || f.mimeType.includes('json')));
      setDataFiles(csvOrJson);
    } catch {}
  };

  const loadFileContent = async (fileId: string) => {
    setSelectedFileId(fileId);
    if (fileId === 'sample') {
      setIsProcessing(true);
      workerRef.current?.postMessage(new Blob([DEFAULT_SAMPLE_CSV], { type: 'text/csv' }));
      return;
    }
    try {
      setIsProcessing(true);
      const res = await filesApi.getContent(fileId);
      workerRef.current?.postMessage(new Blob([res.content], { type: 'text/csv' }));
    } catch {
      setIsProcessing(false);
      toast.error('Failed to load file');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setSelectedFileId('uploaded');
    workerRef.current?.postMessage(file);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Filter & Sort
  const filteredRows = useMemo(() => {
    let result = [...rows];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(r =>
        columns.some(col => String(r[col] || '').toLowerCase().includes(q))
      );
    }
    if (sortCol) {
      result.sort((a, b) => {
        const valA = a[sortCol];
        const valB = b[sortCol];
        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortAsc ? valA - valB : valB - valA;
        }
        return sortAsc
          ? String(valA).localeCompare(String(valB))
          : String(valB).localeCompare(String(valA));
      });
    }
    return result;
  }, [rows, columns, searchQuery, sortCol, sortAsc]);

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, currentPage]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));

  const handleCellSave = (rowIdx: number, col: string) => {
    const updated = [...rows];
    const num = Number(editValue);
    updated[rowIdx][col] = !isNaN(num) && editValue !== '' ? num : editValue;
    setRows(updated);
    setEditingCell(null);
    toast.success('Cell updated');
  };

  // Simple In-Browser SQL simulation
  const runSQLQuery = () => {
    try {
      const q = sqlQuery.trim().toLowerCase();
      if (q.includes('group by')) {
        // Group by simulation
        const groupMatch = q.match(/group by (\w+)/);
        const groupCol = groupMatch ? groupMatch[1] : columns[0];
        const agg: Record<string, { count: number; total: number }> = {};
        rows.forEach(r => {
          const key = String(r[groupCol] || 'Other');
          if (!agg[key]) agg[key] = { count: 0, total: 0 };
          agg[key].count += 1;
          agg[key].total += typeof r[metricCol] === 'number' ? r[metricCol] : 1;
        });
        const res = Object.entries(agg).map(([k, v]) => ({
          [groupCol]: k,
          count: v.count,
          [`total_${metricCol}`]: v.total,
        }));
        setSqlResults(res);
      } else {
        // Simple select & limit
        setSqlResults(filteredRows.slice(0, 15));
      }
      toast.success('Query executed successfully');
    } catch {
      toast.error('SQL query syntax error');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-violet-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
            NexusDB Data Studio
          </h1>
          <p className="text-white/40 text-sm mt-1">Interactive data grid, in-browser SQL engine, and dynamic chart builder</p>
        </div>

        <div className="flex items-center gap-3">
          {/* File Selector */}
          <select
            value={selectedFileId}
            onChange={e => loadFileContent(e.target.value)}
            disabled={isProcessing}
            className="p-2 rounded-xl glass border border-white/10 text-xs text-white bg-transparent"
          >
            <option value="sample" className="bg-slate-900 text-white">Sample Sales Dataset (CSV)</option>
            {selectedFileId === 'uploaded' && (
              <option value="uploaded" className="bg-slate-900 text-cyan">Uploaded Local File</option>
            )}
            {dataFiles.map(f => (
              <option key={f.id} value={f.id} className="bg-slate-900 text-white">
                {f.originalName}
              </option>
            ))}
          </select>

          {/* Hidden File Input & Upload Trigger */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl glass border border-white/10 hover:border-cyan/40 hover:bg-white/5 text-xs text-white transition-all disabled:opacity-50"
            title="Upload CSV or JSON file from disk"
          >
            <FiUpload size={14} className="text-cyan" />
            <span>Upload File</span>
          </button>

          <div className="flex items-center gap-1.5 p-1.5 glass rounded-2xl border border-white/10">
            <button
              onClick={() => setActiveTab('grid')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                activeTab === 'grid' ? 'bg-cyan/20 text-cyan' : 'text-white/50 hover:text-white'
              }`}
            >
              <FiTable size={14} /> Data Grid
            </button>
            <button
              onClick={() => setActiveTab('sql')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                activeTab === 'sql' ? 'bg-cyan/20 text-cyan' : 'text-white/50 hover:text-white'
              }`}
            >
              <FiPlay size={14} /> SQL Console
            </button>
            <button
              onClick={() => setActiveTab('charts')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                activeTab === 'charts' ? 'bg-cyan/20 text-cyan' : 'text-white/50 hover:text-white'
              }`}
            >
              <FiBarChart2 size={14} /> Visual Charts
            </button>
          </div>
        </div>
      </div>

      {/* DATA GRID TAB */}
      {activeTab === 'grid' && (
        <div className="glass-strong rounded-3xl p-5 border border-cyan/20 space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" size={14} />
              <input
                type="text"
                placeholder="Search records..."
                value={searchQuery}
                onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-3 py-2 rounded-xl glass border border-white/10 text-xs text-white focus:outline-none focus:border-cyan"
              />
            </div>
            <div className="text-xs text-white/40 font-mono flex items-center gap-2">
              {isProcessing && (
                <span className="flex items-center gap-1.5 text-cyan animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan animate-ping" />
                  Worker parsing...
                </span>
              )}
              <span>Showing {filteredRows.length} rows ({columns.length} columns)</span>
            </div>
          </div>

          {isProcessing ? (
            <div className="flex flex-col items-center justify-center py-20 space-y-3 rounded-2xl border border-white/5 bg-black/20">
              <div className="w-8 h-8 border-2 border-cyan/20 border-t-cyan rounded-full animate-spin" />
              <div className="text-xs font-mono text-cyan/80 tracking-wider uppercase animate-pulse">
                Parsing dataset in background Web Worker...
              </div>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-2xl border border-white/5 custom-scrollbar">
                <table className="w-full text-left text-xs text-white/80">
                  <thead className="bg-white/5 text-white/40 font-mono uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="p-3 w-12 text-center">#</th>
                      {columns.map(col => (
                        <th
                          key={col}
                          onClick={() => {
                            if (sortCol === col) setSortAsc(!sortAsc);
                            else { setSortCol(col); setSortAsc(true); }
                          }}
                          className="p-3 cursor-pointer hover:text-cyan transition-colors"
                        >
                          <div className="flex items-center gap-1.5">
                            <span>{col}</span>
                            {sortCol === col && (
                              <span className="text-cyan font-bold">{sortAsc ? '▲' : '▼'}</span>
                            )}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono">
                    {paginatedRows.map((row, rIdx) => {
                      const actualIdx = (currentPage - 1) * pageSize + rIdx;
                      return (
                        <tr key={rIdx} className="hover:bg-white/5 transition-colors">
                          <td className="p-3 text-center text-white/30">{actualIdx + 1}</td>
                          {columns.map(col => {
                            const isEditing = editingCell?.rowIdx === actualIdx && editingCell?.col === col;
                            return (
                              <td
                                key={col}
                                onDoubleClick={() => {
                                  setEditingCell({ rowIdx: actualIdx, col });
                                  setEditValue(String(row[col] ?? ''));
                                }}
                                className="p-3 truncate max-w-xs relative group cursor-pointer"
                              >
                                {isEditing ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editValue}
                                      onChange={e => setEditValue(e.target.value)}
                                      onKeyDown={e => e.key === 'Enter' && handleCellSave(actualIdx, col)}
                                      className="px-2 py-1 rounded bg-black/60 border border-cyan text-xs text-white focus:outline-none w-full"
                                    />
                                    <button onClick={() => handleCellSave(actualIdx, col)} className="p-1 text-cyan">
                                      <FiCheck size={14} />
                                    </button>
                                    <button onClick={() => setEditingCell(null)} className="p-1 text-red-400">
                                      <FiX size={14} />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between">
                                    <span className={typeof row[col] === 'number' ? 'text-cyan' : ''}>
                                      {String(row[col] ?? '')}
                                    </span>
                                    <FiEdit2 size={11} className="opacity-0 group-hover:opacity-40 text-white/50 ml-1" />
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between text-xs text-white/40 pt-2">
                <div>Page {currentPage} of {totalPages}</div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                    className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                    className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* SQL CONSOLE TAB */}
      {activeTab === 'sql' && (
        <div className="glass-strong rounded-3xl p-6 border border-violet-500/20 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <FiPlay className="text-violet-400" /> In-Browser SQL Runner
            </h3>
            <span className="text-xs text-white/40 font-mono">Table: `table` ({rows.length} records)</span>
          </div>

          <div className="relative">
            <textarea
              value={sqlQuery}
              onChange={e => setSqlQuery(e.target.value)}
              rows={4}
              className="w-full p-4 rounded-2xl bg-black/60 border border-violet-500/30 text-xs font-mono text-cyan focus:outline-none focus:border-violet-400"
            />
            <button
              onClick={runSQLQuery}
              className="absolute right-3 bottom-3 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 text-black font-bold text-xs shadow-lg shadow-violet-500/20 hover:scale-105 transition-all flex items-center gap-2"
            >
              <FiPlay size={14} /> Execute Query
            </button>
          </div>

          {sqlResults && (
            <div className="space-y-2 pt-4 border-t border-white/5">
              <h4 className="text-xs font-mono text-white/40 uppercase tracking-wider">Results ({sqlResults.length})</h4>
              <div className="overflow-x-auto rounded-2xl border border-white/5 bg-black/40">
                <table className="w-full text-left text-xs text-white/80 font-mono">
                  <thead className="bg-white/5 text-white/40 text-[10px]">
                    <tr>
                      {sqlResults.length > 0 && Object.keys(sqlResults[0]).map(k => (
                        <th key={k} className="p-3">{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {sqlResults.map((r, i) => (
                      <tr key={i} className="hover:bg-white/5">
                        {Object.values(r).map((v: any, vi) => (
                          <td key={vi} className="p-3 text-cyan">{String(v)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VISUAL CHARTS TAB */}
      {activeTab === 'charts' && (
        <div className="glass-strong rounded-3xl p-6 border border-emerald-500/20 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/5 pb-4">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setChartType('bar')}
                className={`p-2 rounded-xl text-xs font-medium flex items-center gap-1.5 ${chartType === 'bar' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'glass text-white/40'}`}
              >
                <FiBarChart2 size={15} /> Bar
              </button>
              <button
                onClick={() => setChartType('line')}
                className={`p-2 rounded-xl text-xs font-medium flex items-center gap-1.5 ${chartType === 'line' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'glass text-white/40'}`}
              >
                <FiTrendingUp size={15} /> Line
              </button>
              <button
                onClick={() => setChartType('pie')}
                className={`p-2 rounded-xl text-xs font-medium flex items-center gap-1.5 ${chartType === 'pie' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'glass text-white/40'}`}
              >
                <FiPieChart size={15} /> Pie
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-white/40">Category (X):</span>
                <select
                  value={xAxisCol}
                  onChange={e => setXAxisCol(e.target.value)}
                  className="p-1.5 rounded-xl glass border border-white/10 text-xs text-white bg-transparent"
                >
                  {columns.map(c => <option key={c} value={c} className="bg-slate-900 text-white">{c}</option>)}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs text-white/40">Metric (Y):</span>
                <select
                  value={metricCol}
                  onChange={e => setMetricCol(e.target.value)}
                  className="p-1.5 rounded-xl glass border border-white/10 text-xs text-white bg-transparent"
                >
                  {columns.map(c => <option key={c} value={c} className="bg-slate-900 text-white">{c}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="h-80 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <BarChart data={rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey={xAxisCol} stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip contentStyle={{ background: '#0F172A', border: '1px solid rgba(0,240,255,0.2)', borderRadius: '12px' }} />
                  <Legend />
                  <Bar dataKey={metricCol} fill="#00F0FF" radius={[6, 6, 0, 0]} />
                </BarChart>
              ) : chartType === 'line' ? (
                <LineChart data={rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey={xAxisCol} stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip contentStyle={{ background: '#0F172A', border: '1px solid rgba(0,240,255,0.2)', borderRadius: '12px' }} />
                  <Legend />
                  <Line type="monotone" dataKey={metricCol} stroke="#34D399" strokeWidth={3} dot={{ fill: '#00F0FF' }} />
                </LineChart>
              ) : (
                <PieChart>
                  <Tooltip contentStyle={{ background: '#0F172A', border: '1px solid rgba(0,240,255,0.2)', borderRadius: '12px' }} />
                  <Pie data={rows} dataKey={metricCol} nameKey={xAxisCol} cx="50%" cy="50%" outerRadius={110} label>
                    {rows.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                </PieChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
