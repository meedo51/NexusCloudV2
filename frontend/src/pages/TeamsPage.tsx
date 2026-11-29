import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiUsers, FiPlus, FiCheckSquare, FiSquare, FiCalendar,
  FiTag, FiPaperclip, FiMoreVertical, FiTrash2, FiEdit2,
  FiClock, FiAlertCircle, FiX, FiCheck
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { teamsApi, filesApi } from '../services/api';
import { KanbanBoard, KanbanColumn, KanbanCard, FileItem } from '../types';

const PRIORITY_COLORS = {
  urgent: 'bg-red-500/20 text-red-400 border-red-500/30',
  high: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  medium: 'bg-cyan/20 text-cyan border-cyan/30',
  low: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
};

export default function TeamsPage() {
  const [boards, setBoards] = useState<KanbanBoard[]>([]);
  const [currentBoard, setCurrentBoard] = useState<KanbanBoard | null>(null);
  const [columns, setColumns] = useState<KanbanColumn[]>([]);
  const [cards, setCards] = useState<KanbanCard[]>([]);
  const [loading, setLoading] = useState(true);

  // New Board Modal
  const [showNewBoard, setShowNewBoard] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [newBoardDesc, setNewBoardDesc] = useState('');

  // Card Modal / Editor
  const [activeCard, setActiveCard] = useState<KanbanCard | null>(null);
  const [showCardModal, setShowCardModal] = useState(false);
  const [newChecklistText, setNewChecklistText] = useState('');

  // New Card Quick Input
  const [addingCardColId, setAddingCardColId] = useState<string | null>(null);
  const [newCardTitle, setNewCardTitle] = useState('');

  // Drag and Drop state
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  useEffect(() => {
    loadBoards();
  }, []);

  const loadBoards = async () => {
    setLoading(true);
    try {
      const data = await teamsApi.getBoards();
      setBoards(data);
      if (data.length > 0) {
        loadBoardDetails(data[0].id);
      } else {
        // Auto-seed first board
        const created = await teamsApi.createBoard({
          title: 'Project Roadmap',
          description: 'Team tasks and milestone tracking',
        });
        setBoards([created]);
        loadBoardDetails(created.id);
      }
    } catch {
      toast.error('Failed to load boards');
    }
    setLoading(false);
  };

  const loadBoardDetails = async (id: string) => {
    try {
      const board = await teamsApi.getBoard(id);
      setCurrentBoard(board);
      setColumns(board.columns || []);
      setCards(board.cards || []);
    } catch {
      toast.error('Failed to load board details');
    }
  };

  const handleCreateBoard = async () => {
    if (!newBoardTitle.trim()) return;
    try {
      const board = await teamsApi.createBoard({
        title: newBoardTitle.trim(),
        description: newBoardDesc.trim(),
      });
      setBoards(prev => [board, ...prev]);
      setShowNewBoard(false);
      setNewBoardTitle('');
      setNewBoardDesc('');
      loadBoardDetails(board.id);
      toast.success('Board created');
    } catch {
      toast.error('Failed to create board');
    }
  };

  const handleAddCard = async (columnId: string) => {
    if (!newCardTitle.trim() || !currentBoard) return;
    try {
      const card = await teamsApi.createCard(currentBoard.id, {
        columnId,
        title: newCardTitle.trim(),
        priority: 'medium',
        checklists: [],
        tags: [],
      });
      setCards(prev => [...prev, card]);
      setNewCardTitle('');
      setAddingCardColId(null);
      toast.success('Card added');
    } catch {
      toast.error('Failed to add card');
    }
  };

  const moveCardColumn = async (cardId: string, newColId: string) => {
    try {
      const updated = await teamsApi.updateCard(cardId, { columnId: newColId });
      setCards(prev => prev.map(c => (c.id === cardId ? updated : c)));
      toast.success('Card moved');
    } catch {
      toast.error('Failed to move card');
    }
  };

  const handleSaveCardModal = async () => {
    if (!activeCard) return;
    try {
      const updated = await teamsApi.updateCard(activeCard.id, activeCard);
      setCards(prev => prev.map(c => (c.id === activeCard.id ? updated : c)));
      setShowCardModal(false);
      toast.success('Card updated');
    } catch {
      toast.error('Failed to update card');
    }
  };

  const handleDeleteCard = async (id: string) => {
    try {
      await teamsApi.deleteCard(id);
      setCards(prev => prev.filter(c => c.id !== id));
      setShowCardModal(false);
      toast.success('Card deleted');
    } catch {
      toast.error('Failed to delete card');
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full space-y-6">
      {/* Header & Board Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-white leading-tight flex items-center gap-2">
            Boards
          </h1>
          <p className="text-sm text-fg-muted mt-1">Plan work on Kanban boards with cards and checklists.</p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={currentBoard?.id || ''}
            onChange={e => loadBoardDetails(e.target.value)}
            className="p-2 rounded-xl glass border border-white/10 text-xs text-white bg-transparent"
          >
            {boards.map(b => (
              <option key={b.id} value={b.id} className="bg-slate-900 text-white">
                {b.title}
              </option>
            ))}
          </select>

          <button
            onClick={() => setShowNewBoard(true)}
            className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs hover:bg-amber-500/30 transition-colors flex items-center gap-1.5 font-medium"
          >
            <FiPlus size={14} /> New Board
          </button>
        </div>
      </div>

      {/* KANBAN BOARD COLUMNS */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-start">
        {columns.map(col => {
          const colCards = cards.filter(c => c.columnId === col.id);
          const isOver = dragOverColId === col.id;
          return (
            <div
              key={col.id}
              onDragOver={e => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverColId !== col.id) setDragOverColId(col.id);
              }}
              onDragLeave={e => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                setDragOverColId(null);
              }}
              onDrop={e => {
                e.preventDefault();
                const cardId = e.dataTransfer.getData('text/plain') || draggedCardId;
                if (cardId) {
                  moveCardColumn(cardId, col.id);
                }
                setDragOverColId(null);
                setDraggedCardId(null);
              }}
              className={`glass-strong rounded-3xl p-4 border space-y-3 min-h-[520px] flex flex-col transition-all ${
                isOver ? 'border-cyan shadow-lg shadow-cyan/10 bg-cyan/5' : 'border-white/5'
              }`}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.color }} />
                  <h3 className="font-semibold text-xs text-white uppercase tracking-wider">{col.title}</h3>
                  <span className="text-[11px] text-fg-subtle px-1.5 py-0.5 rounded-full bg-white/5">
                    {colCards.length}
                  </span>
                </div>

                <button aria-label="Add" title="Add"
                  onClick={() => setAddingCardColId(addingCardColId === col.id ? null : col.id)}
                  className="p-1 rounded-lg hover:bg-white/10 text-fg-subtle hover:text-white"
                >
                  <FiPlus size={14} />
                </button>
              </div>

              {/* Add Card Quick Input */}
              {addingCardColId === col.id && (
                <div className="p-3 glass rounded-2xl border border-cyan/30 space-y-2">
                  <input
                    type="text"
                    placeholder="Task summary..."
                    autoFocus
                    value={newCardTitle}
                    onChange={e => setNewCardTitle(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleAddCard(col.id)}
                    className="w-full p-2 rounded-xl bg-black/60 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      onClick={() => setAddingCardColId(null)}
                      className="px-2.5 py-1 text-[11px] text-fg-subtle hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => handleAddCard(col.id)}
                      className="px-3 py-1 rounded-lg bg-cyan text-black font-semibold text-[11px]"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}

              {/* Cards List */}
              <div className="flex-1 space-y-2.5 overflow-y-auto custom-scrollbar pr-1">
                {colCards.map(card => {
                  const checklistTotal = card.checklists?.length || 0;
                  const checklistDone = card.checklists?.filter(ci => ci.done).length || 0;
                  const isBeingDragged = draggedCardId === card.id;
                  return (
                    <div
                      key={card.id}
                      draggable={true}
                      onDragStart={(e: React.DragEvent<HTMLDivElement>) => {
                        e.dataTransfer.setData('text/plain', card.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggedCardId(card.id);
                      }}
                      onDragEnd={() => {
                        setDraggedCardId(null);
                        setDragOverColId(null);
                      }}
                      onClick={() => {
                        setActiveCard({ ...card });
                        setShowCardModal(true);
                      }}
                      className={`p-3.5 glass-card rounded-2xl border cursor-grab active:cursor-grabbing space-y-2.5 transition-all group ${
                        isBeingDragged
                          ? 'opacity-40 border-dashed border-cyan scale-95'
                          : 'border-white/5 hover:border-cyan/30 hover:scale-[1.02]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-[11px] font-mono px-2 py-0.5 rounded-full border uppercase ${PRIORITY_COLORS[card.priority] || PRIORITY_COLORS.medium}`}>
                          {card.priority}
                        </span>

                        {/* Move selector for keyboard/mobile fallback */}
                        <select
                          onClick={e => e.stopPropagation()}
                          onChange={e => moveCardColumn(card.id, e.target.value)}
                          value={col.id}
                          className="text-[11px] bg-black/40 text-fg-subtle hover:text-white border border-white/10 rounded px-1.5 py-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          {columns.map(c => (
                            <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                              {c.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <h4 className="text-xs font-medium text-white/90 leading-snug">{card.title}</h4>

                      {card.description && (
                        <p className="text-[11px] text-fg-subtle line-clamp-2">{card.description}</p>
                      )}

                      {/* Checklist progress */}
                      {checklistTotal > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-fg-subtle">
                            <span className="flex items-center gap-1">
                              <FiCheckSquare size={11} className="text-cyan" /> {checklistDone}/{checklistTotal}
                            </span>
                            <span>{Math.round((checklistDone / checklistTotal) * 100)}%</span>
                          </div>
                          <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-cyan rounded-full transition-all"
                              style={{ width: `${(checklistDone / checklistTotal) * 100}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Card Detail / Edit Modal */}
      {showCardModal && activeCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-lg glass-strong rounded-3xl p-6 border border-cyan/30 space-y-4 max-h-[85vh] overflow-y-auto custom-scrollbar"
          >
            <div className="flex items-center justify-between">
              <input
                type="text"
                value={activeCard.title}
                onChange={e => setActiveCard({ ...activeCard, title: e.target.value })}
                className="text-base font-bold text-white bg-transparent border-b border-transparent hover:border-white/20 focus:border-cyan focus:outline-none w-full mr-4"
              />
              <button aria-label="Close" title="Close" onClick={() => setShowCardModal(false)} className="text-fg-subtle hover:text-white">
                <FiX size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-fg-subtle uppercase">Priority:</label>
                <select
                  value={activeCard.priority}
                  onChange={e => setActiveCard({ ...activeCard, priority: e.target.value as any })}
                  className="w-full p-2 rounded-xl glass border border-white/10 text-xs text-white bg-transparent mt-1"
                >
                  <option value="low" className="bg-slate-900">Low</option>
                  <option value="medium" className="bg-slate-900">Medium</option>
                  <option value="high" className="bg-slate-900">High</option>
                  <option value="urgent" className="bg-slate-900">Urgent</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-fg-subtle uppercase">Column Status:</label>
                <select
                  value={activeCard.columnId}
                  onChange={e => setActiveCard({ ...activeCard, columnId: e.target.value })}
                  className="w-full p-2 rounded-xl glass border border-white/10 text-xs text-white bg-transparent mt-1"
                >
                  {columns.map(c => (
                    <option key={c.id} value={c.id} className="bg-slate-900">
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] text-fg-subtle uppercase">Description:</label>
              <textarea
                rows={3}
                value={activeCard.description || ''}
                onChange={e => setActiveCard({ ...activeCard, description: e.target.value })}
                placeholder="Add card details..."
                className="w-full p-3 rounded-xl glass border border-white/10 text-xs text-white focus:outline-none focus:border-cyan mt-1"
              />
            </div>

            {/* Checklist */}
            <div className="space-y-2">
              <label className="text-[11px] text-fg-subtle uppercase flex items-center justify-between">
                <span>Checklist Items:</span>
              </label>

              <div className="space-y-1.5">
                {(activeCard.checklists || []).map((item, idx) => (
                  <div key={item.id || idx} className="flex items-center gap-2 p-2 rounded-xl glass text-xs">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={e => {
                        const updated = [...(activeCard.checklists || [])];
                        updated[idx].done = e.target.checked;
                        setActiveCard({ ...activeCard, checklists: updated });
                      }}
                      className="accent-cyan"
                    />
                    <span className={`flex-1 ${item.done ? 'line-through text-fg-subtle' : 'text-white'}`}>
                      {item.text}
                    </span>
                    <button
                      onClick={() => {
                        const updated = activeCard.checklists?.filter((_, i) => i !== idx);
                        setActiveCard({ ...activeCard, checklists: updated });
                      }}
                      className="text-red-400 p-1"
                    >
                      <FiTrash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Add item..."
                  value={newChecklistText}
                  onChange={e => setNewChecklistText(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && newChecklistText.trim()) {
                      const updated = [...(activeCard.checklists || []), { id: String(Date.now()), text: newChecklistText.trim(), done: false }];
                      setActiveCard({ ...activeCard, checklists: updated });
                      setNewChecklistText('');
                    }
                  }}
                  className="flex-1 px-3 py-1.5 rounded-xl glass border border-white/10 text-xs text-white focus:outline-none"
                />
                <button
                  onClick={() => {
                    if (newChecklistText.trim()) {
                      const updated = [...(activeCard.checklists || []), { id: String(Date.now()), text: newChecklistText.trim(), done: false }];
                      setActiveCard({ ...activeCard, checklists: updated });
                      setNewChecklistText('');
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-cyan/20 text-cyan text-xs"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-white/5">
              <button
                onClick={() => handleDeleteCard(activeCard.id)}
                className="px-3 py-2 rounded-xl glass text-xs text-red-400 hover:bg-red-500/10 flex items-center gap-1"
              >
                <FiTrash2 size={14} /> Delete
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowCardModal(false)}
                  className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveCardModal}
                  className="px-4 py-2 rounded-xl bg-cyan hover:bg-cyan/85 text-space font-semibold text-xs shadow-md"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* New Board Modal */}
      {showNewBoard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md glass-strong rounded-3xl p-6 border border-amber-500/30 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Create Kanban Board</h3>
              <button aria-label="Close" title="Close" onClick={() => setShowNewBoard(false)} className="text-fg-subtle hover:text-white">
                <FiX size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Board title..."
                value={newBoardTitle}
                onChange={e => setNewBoardTitle(e.target.value)}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
              />
              <textarea
                placeholder="Description..."
                value={newBoardDesc}
                onChange={e => setNewBoardDesc(e.target.value)}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400 h-24"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowNewBoard(false)}
                className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateBoard}
                className="px-4 py-2 rounded-xl bg-cyan hover:bg-cyan/85 text-space font-semibold text-xs shadow-md"
              >
                Create Board
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
