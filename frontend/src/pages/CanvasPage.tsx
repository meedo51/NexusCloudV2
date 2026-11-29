import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  FiSquare, FiCircle, FiMinus, FiArrowUpRight, FiFileText,
  FiEdit2, FiMove, FiTrash2, FiSave, FiDownload, FiPlus,
  FiZoomIn, FiZoomOut, FiRotateCcw, FiCheck, FiFolder
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { canvasApi } from '../services/api';
import { CanvasDocument } from '../types';

interface CanvasElement {
  id: string;
  type: 'rect' | 'circle' | 'line' | 'arrow' | 'note' | 'text' | 'draw';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  fill?: string;
  text?: string;
  points?: { x: number; y: number }[];
  fontSize?: number;
}

const COLORS = ['#00F0FF', '#FF6B6B', '#FFD93D', '#4ADE80', '#A78BFA', '#FFFFFF'];
const STICKY_COLORS = ['#FEF08A', '#BAE6FD', '#BBF7D0', '#FBCFE8', '#DDD6FE'];

import { db } from '../services/db';
import { writeOPFSFile, readOPFSText } from '../services/opfs';
import { enqueueMutation, syncNow } from '../services/sync';

export default function CanvasPage() {
  const [documents, setDocuments] = useState<CanvasDocument[]>([]);
  const [currentDoc, setCurrentDoc] = useState<CanvasDocument | null>(null);
  const [elements, setElements] = useState<CanvasElement[]>([]);
  const [tool, setTool] = useState<'select' | 'rect' | 'circle' | 'arrow' | 'note' | 'text' | 'draw'>('select');
  const [color, setColor] = useState('#00F0FF');
  const [stickyColor, setStickyColor] = useState(STICKY_COLORS[0]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentPathRef = useRef<{ x: number; y: number }[]>([]);

  useEffect(() => {
    loadDocuments();
  }, []);

  const loadDocuments = async () => {
    // 1. Load from local Dexie
    try {
      const localCanvases = await db.offlineCanvases.toArray();
      if (localCanvases.length > 0) {
        const localDocs: CanvasDocument[] = localCanvases.map(c => ({
          id: c.id,
          name: c.title,
          elements: JSON.parse(c.data || '[]'),
          userId: '',
          appState: {},
          version: 1,
          createdAt: c.updatedAt,
          updatedAt: c.updatedAt,
        }));
        setDocuments(localDocs);
        loadDoc(localDocs[0].id);
      }
    } catch {}

    // 2. Fetch fresh list from server if online
    if (navigator.onLine) {
      try {
        const docs = await canvasApi.list();
        setDocuments(docs);
        if (docs.length > 0) {
          loadDoc(docs[0].id);
        } else {
          createNewDoc();
        }
      } catch {}
    } else {
      const localCanvases = await db.offlineCanvases.toArray();
      if (localCanvases.length === 0) {
        createNewDoc();
      }
    }
  };

  const loadDoc = async (id: string) => {
    // 1. Try local OPFS / Dexie
    try {
      const localCanvas = await db.offlineCanvases.get(id);
      const opfsData = await readOPFSText(`canvas_${id}`);
      if (localCanvas || opfsData) {
        const parsed = JSON.parse(opfsData || localCanvas?.data || '[]');
        setCurrentDoc({
          id,
          name: localCanvas?.title || 'Canvas',
          elements: parsed,
          userId: '',
          appState: {},
          version: 1,
          createdAt: localCanvas?.updatedAt || new Date().toISOString(),
          updatedAt: localCanvas?.updatedAt || new Date().toISOString(),
        });
        setElements(parsed);
      }
    } catch {}

    // 2. If online, fetch latest
    if (navigator.onLine) {
      try {
        const doc = await canvasApi.get(id);
        setCurrentDoc(doc);
        setElements(doc.elements || []);
        await db.offlineCanvases.put({
          id: doc.id,
          title: doc.name,
          data: JSON.stringify(doc.elements || []),
          updatedAt: doc.updatedAt,
        });
        await writeOPFSFile(`canvas_${doc.id}`, JSON.stringify(doc.elements || []));
      } catch {
        if (navigator.onLine) toast.error('Failed to sync canvas from server');
      }
    }
  };

  const createNewDoc = async () => {
    const defaultElements: CanvasElement[] = [
      { id: '1', type: 'note', x: 100, y: 100, width: 160, height: 140, color: '#FEF08A', text: '💡 NexusCanvas\nBrainstorm ideas freely here!' },
      { id: '2', type: 'rect', x: 320, y: 100, width: 160, height: 100, color: '#00F0FF', text: 'Architecture' },
      { id: '3', type: 'arrow', x: 260, y: 150, width: 60, height: 0, color: '#4ADE80' },
    ];
    const newId = `canvas_${Date.now()}`;
    const newName = `Canvas ${new Date().toLocaleDateString()}`;
    const now = new Date().toISOString();

    const localDoc: CanvasDocument = {
      id: newId,
      name: newName,
      elements: defaultElements,
      userId: '',
      appState: {},
      version: 1,
      createdAt: now,
      updatedAt: now,
    };

    await db.offlineCanvases.put({
      id: newId,
      title: newName,
      data: JSON.stringify(defaultElements),
      updatedAt: now,
    });
    await writeOPFSFile(`canvas_${newId}`, JSON.stringify(defaultElements));

    setDocuments(prev => [localDoc, ...prev]);
    setCurrentDoc(localDoc);
    setElements(defaultElements);

    if (navigator.onLine) {
      try {
        const doc = await canvasApi.create({
          name: newName,
          elements: defaultElements,
        });
        await db.offlineCanvases.delete(newId);
        await db.offlineCanvases.put({
          id: doc.id,
          title: doc.name,
          data: JSON.stringify(doc.elements || []),
          updatedAt: doc.updatedAt,
        });
        await writeOPFSFile(`canvas_${doc.id}`, JSON.stringify(doc.elements || []));
        setCurrentDoc(doc);
      } catch {}
    } else {
      enqueueMutation({ type: 'canvas.create', clientId: newId, payload: { name: newName, elements: defaultElements } });
      syncNow();
    }
    toast.success('Canvas ready');
  };

  const saveCurrentDoc = async () => {
    if (!currentDoc) return;
    const now = new Date().toISOString();

    // 1. Save to local Dexie & OPFS immediately
    try {
      await db.offlineCanvases.put({
        id: currentDoc.id,
        title: currentDoc.name,
        data: JSON.stringify(elements),
        updatedAt: now,
      });
      await writeOPFSFile(`canvas_${currentDoc.id}`, JSON.stringify(elements));
    } catch {}

    // 2. Cloud sync / queue
    if (navigator.onLine) {
      try {
        await canvasApi.update(currentDoc.id, { elements });
        toast.success('Canvas saved (synced)');
      } catch {
        enqueueMutation({ type: 'canvas.save', entityId: currentDoc.id, payload: { elements } });
        syncNow();
        toast.success('Canvas saved locally (sync pending)');
      }
    } else {
      enqueueMutation({ type: 'canvas.save', entityId: currentDoc.id, payload: { elements } });
      syncNow();
      toast.success('Canvas saved locally (sync pending)');
    }
  };

  // Canvas Redraw Loop
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    // Draw Grid Dots
    const gridSize = 40;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let x = -pan.x / zoom; x < (canvas.width - pan.x) / zoom; x += gridSize) {
      for (let y = -pan.y / zoom; y < (canvas.height - pan.y) / zoom; y += gridSize) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw Elements
    elements.forEach(el => {
      ctx.save();
      ctx.strokeStyle = el.color;
      ctx.lineWidth = 2;

      if (el.id === selectedId) {
        ctx.shadowColor = el.color;
        ctx.shadowBlur = 10;
      }

      if (el.type === 'rect') {
        ctx.fillStyle = el.color + '22';
        ctx.beginPath();
        ctx.roundRect(el.x, el.y, el.width, el.height, 8);
        ctx.fill();
        ctx.stroke();
        if (el.text) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '12px sans-serif';
          ctx.fillText(el.text, el.x + 12, el.y + el.height / 2 + 4);
        }
      } else if (el.type === 'circle') {
        ctx.fillStyle = el.color + '22';
        ctx.beginPath();
        ctx.arc(el.x + el.width / 2, el.y + el.height / 2, el.width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (el.type === 'arrow') {
        ctx.beginPath();
        ctx.moveTo(el.x, el.y);
        ctx.lineTo(el.x + el.width, el.y + el.height);
        ctx.stroke();
        // Arrow head
        const angle = Math.atan2(el.height, el.width);
        ctx.beginPath();
        ctx.moveTo(el.x + el.width, el.y + el.height);
        ctx.lineTo(el.x + el.width - 12 * Math.cos(angle - Math.PI / 6), el.y + el.height - 12 * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(el.x + el.width, el.y + el.height);
        ctx.lineTo(el.x + el.width - 12 * Math.cos(angle + Math.PI / 6), el.y + el.height - 12 * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      } else if (el.type === 'note') {
        ctx.fillStyle = el.color;
        ctx.shadowColor = 'rgba(0,0,0,0.3)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.roundRect(el.x, el.y, el.width, el.height, 12);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 12px sans-serif';
        const lines = (el.text || '').split('\n');
        lines.forEach((line, li) => {
          ctx.fillText(line, el.x + 12, el.y + 24 + li * 18);
        });
      } else if (el.type === 'text') {
        ctx.fillStyle = el.color;
        ctx.font = '14px sans-serif';
        ctx.fillText(el.text || 'Text', el.x, el.y);
      } else if (el.type === 'draw' && el.points && el.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        el.points.forEach(p => ctx.lineTo(p.x, p.y));
        ctx.stroke();
      }

      ctx.restore();
    });

    ctx.restore();
  }, [elements, zoom, pan, selectedId]);

  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = canvasRef.current.parentElement?.clientWidth || 800;
        canvasRef.current.height = canvasRef.current.parentElement?.clientHeight || 600;
        redraw();
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [redraw]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  // Mouse Handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const clickX = (e.clientX - rect.left - pan.x) / zoom;
    const clickY = (e.clientY - rect.top - pan.y) / zoom;

    if (e.button === 1 || tool === 'select') {
      // Check if clicking existing element
      const hit = [...elements].reverse().find(el =>
        clickX >= el.x && clickX <= el.x + el.width && clickY >= el.y && clickY <= el.y + el.height
      );
      if (hit) {
        setSelectedId(hit.id);
        return;
      }
      setSelectedId(null);
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    if (tool === 'draw') {
      setIsDrawing(true);
      currentPathRef.current = [{ x: clickX, y: clickY }];
    } else {
      // Create new shape element
      const newEl: CanvasElement = {
        id: String(Date.now()),
        type: tool,
        x: clickX,
        y: clickY,
        width: tool === 'note' ? 160 : tool === 'circle' ? 100 : tool === 'arrow' ? 80 : 140,
        height: tool === 'note' ? 140 : tool === 'circle' ? 100 : tool === 'arrow' ? 0 : 80,
        color: tool === 'note' ? stickyColor : color,
        text: tool === 'note' ? 'New Note' : tool === 'text' ? 'Double click to edit' : '',
      };
      setElements(prev => [...prev, newEl]);
      setSelectedId(newEl.id);
      setTool('select');
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
      return;
    }
    if (isDrawing) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = (e.clientX - rect.left - pan.x) / zoom;
      const y = (e.clientY - rect.top - pan.y) / zoom;
      currentPathRef.current.push({ x, y });
      redraw();
    }
  };

  const handleMouseUp = () => {
    if (isPanning) setIsPanning(false);
    if (isDrawing) {
      setIsDrawing(false);
      if (currentPathRef.current.length > 1) {
        setElements(prev => [
          ...prev,
          {
            id: String(Date.now()),
            type: 'draw',
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            color,
            points: [...currentPathRef.current],
          },
        ]);
      }
      currentPathRef.current = [];
    }
  };

  const exportCanvasImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${currentDoc?.name || 'canvas'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    toast.success('Canvas exported as PNG');
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    setElements(prev => prev.filter(el => el.id !== selectedId));
    setSelectedId(null);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-4 flex flex-col h-[calc(100vh-5rem)]">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-cyan to-blue-500 flex items-center justify-center font-bold text-black text-sm">
            🎨
          </div>
          <div>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              Whiteboard
              <span className="text-xs px-2 py-0.5 rounded-full bg-cyan/10 text-cyan border border-cyan/20">
                {currentDoc?.name || 'Untitled'}
              </span>
            </h1>
            <p className="text-xs text-fg-subtle">Infinite collaborative whiteboard</p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={createNewDoc}
            className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 text-xs text-white flex items-center gap-1.5"
          >
            <FiPlus size={14} /> New
          </button>
          <button
            onClick={saveCurrentDoc}
            className="px-3 py-1.5 rounded-xl bg-cyan/20 border border-cyan/30 text-cyan text-xs hover:bg-cyan/30 flex items-center gap-1.5"
          >
            <FiSave size={14} /> Save Cloud
          </button>
          <button
            onClick={exportCanvasImage}
            className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 text-xs text-white flex items-center gap-1.5"
          >
            <FiDownload size={14} /> Export PNG
          </button>
        </div>
      </div>

      {/* Main Canvas Work Area */}
      <div className="flex-1 relative glass-strong rounded-3xl border border-cyan/20 overflow-hidden flex flex-col">
        {/* Floating Toolbar */}
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 p-1.5 glass-strong rounded-2xl border border-white/10 shadow-2xl">
          <button
            onClick={() => setTool('select')}
            className={`p-2 rounded-xl text-xs transition-colors ${tool === 'select' ? 'bg-cyan/20 text-cyan' : 'text-fg-subtle hover:text-white'}`}
            title="Select / Move"
          >
            <FiMove size={16} />
          </button>
          <button
            onClick={() => setTool('rect')}
            className={`p-2 rounded-xl text-xs transition-colors ${tool === 'rect' ? 'bg-cyan/20 text-cyan' : 'text-fg-subtle hover:text-white'}`}
            title="Rectangle"
          >
            <FiSquare size={16} />
          </button>
          <button
            onClick={() => setTool('circle')}
            className={`p-2 rounded-xl text-xs transition-colors ${tool === 'circle' ? 'bg-cyan/20 text-cyan' : 'text-fg-subtle hover:text-white'}`}
            title="Circle"
          >
            <FiCircle size={16} />
          </button>
          <button
            onClick={() => setTool('arrow')}
            className={`p-2 rounded-xl text-xs transition-colors ${tool === 'arrow' ? 'bg-cyan/20 text-cyan' : 'text-fg-subtle hover:text-white'}`}
            title="Arrow"
          >
            <FiArrowUpRight size={16} />
          </button>
          <button
            onClick={() => setTool('note')}
            className={`p-2 rounded-xl text-xs transition-colors ${tool === 'note' ? 'bg-cyan/20 text-cyan' : 'text-fg-subtle hover:text-white'}`}
            title="Sticky Note"
          >
            <FiFileText size={16} />
          </button>
          <button
            onClick={() => setTool('draw')}
            className={`p-2 rounded-xl text-xs transition-colors ${tool === 'draw' ? 'bg-cyan/20 text-cyan' : 'text-fg-subtle hover:text-white'}`}
            title="Freehand Pen"
          >
            <FiEdit2 size={16} />
          </button>

          <div className="w-[1px] h-5 bg-white/10 mx-1" />

          {/* Color Pickers */}
          <div className="flex items-center gap-1">
            {COLORS.map(c => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-4 h-4 rounded-full border transition-transform ${color === c ? 'scale-125 border-white' : 'border-transparent opacity-60'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          {selectedId && (
            <>
              <div className="w-[1px] h-5 bg-white/10 mx-1" />
              <button
                onClick={deleteSelected}
                className="p-2 text-red-400 hover:text-red-300 rounded-xl"
                title="Delete Selected"
              >
                <FiTrash2 size={16} />
              </button>
            </>
          )}
        </div>

        {/* Zoom & Reset Controls */}
        <div className="absolute bottom-4 right-4 z-20 flex items-center gap-1 p-1.5 glass-strong rounded-2xl border border-white/10 text-xs">
          <button aria-label="Zoom out" title="Zoom out" onClick={() => setZoom(z => Math.max(0.3, z - 0.1))} className="p-2 text-fg-subtle hover:text-white">
            <FiZoomOut size={14} />
          </button>
          <span className="font-mono text-fg-muted px-1 w-12 text-center">{Math.round(zoom * 100)}%</span>
          <button aria-label="Zoom in" title="Zoom in" onClick={() => setZoom(z => Math.min(2.5, z + 0.1))} className="p-2 text-fg-subtle hover:text-white">
            <FiZoomIn size={14} />
          </button>
          <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="p-2 text-fg-subtle hover:text-white" title="Reset View">
            <FiRotateCcw size={14} />
          </button>
        </div>

        {/* Canvas DOM */}
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          className="w-full h-full cursor-crosshair"
        />
      </div>
    </div>
  );
}
