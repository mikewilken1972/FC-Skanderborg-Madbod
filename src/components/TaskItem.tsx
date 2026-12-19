import React, { useState } from 'react';
import { doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { User, MessageSquare, Plus, Trash2, CheckCircle2, Clock, Edit2, X, Check, ArrowUp, ArrowDown } from 'lucide-react';
import { db } from '../lib/firebase';
import { Task, TaskComment, TaskStatus } from '../types';
import { cn } from '../lib/utils';
import { getPublicTaskDescription } from '../lib/volunteerUtils';

interface TaskItemProps {
  task: Task;
  isAdmin: boolean;
  shiftDisableSelfSignup?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  disableMoveUp?: boolean;
  disableMoveDown?: boolean;
  onOpenShiftSignup?: () => void;
  key?: any;
}

export function TaskItem({
  task,
  isAdmin,
  shiftDisableSelfSignup = false,
  onMoveUp,
  onMoveDown,
  disableMoveUp,
  disableMoveDown,
  onOpenShiftSignup,
}: TaskItemProps) {
  const [isTaking, setIsTaking] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [showComments, setShowComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [authorInput, setAuthorInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRemoveName, setConfirmRemoveName] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');

  // Edit states
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDescription, setEditDescription] = useState(task.description || '');
  const [editStartTime, setEditStartTime] = useState(task.startTime || '');
  const [editEndTime, setEditEndTime] = useState(task.endTime || '');
  const [editMaxHelpers, setEditMaxHelpers] = useState(task.maxHelpers?.toString() || '');

  const assigneesList = task.assignees || (task.assignedTo ? [task.assignedTo] : []);
  const taskIsFull = task.maxHelpers != null && assigneesList.length >= task.maxHelpers;
  const canTakeMore = !taskIsFull;
  const currentStatus: TaskStatus = task.status || (assigneesList.length > 0 ? 'taget' : 'ledig');

  const visibleDescription = isAdmin ? task.description : getPublicTaskDescription(task.description);

  const handleTakeTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;

    const trimmed = nameInput.trim();
    const newAssignees = [...assigneesList, trimmed];

    await updateDoc(doc(db, 'tasks', task.id), {
      assignees: newAssignees,
      assignedTo: newAssignees[0],
      status: currentStatus === 'ledig' ? 'taget' : currentStatus,
    });
    setIsTaking(false);
    setNameInput('');
  };

  const handleReleaseAssignee = async (nameToRemove: string) => {
    if (confirmRemoveName !== nameToRemove) {
      setConfirmRemoveName(nameToRemove);
      setTimeout(() => {
        setConfirmRemoveName((prev) => (prev === nameToRemove ? null : prev));
      }, 4500);
      return;
    }

    const newAssignees = assigneesList.filter((n) => n !== nameToRemove);
    const nextDetails = { ...(task.volunteerDetails || {}) };
    delete nextDetails[nameToRemove];

    if (task.isDirectBooking && newAssignees.length === 0) {
      await deleteDoc(doc(db, 'tasks', task.id));
    } else {
      const newStatus = newAssignees.length > 0 ? currentStatus : 'ledig';
      await updateDoc(doc(db, 'tasks', task.id), {
        assignees: newAssignees,
        assignedTo: newAssignees.length > 0 ? newAssignees[0] : null,
        volunteerDetails: nextDetails,
        status: newStatus,
      });
    }
    setConfirmRemoveName(null);
  };

  const handleCompleteTask = async () => {
    await updateDoc(doc(db, 'tasks', task.id), { status: 'udført' });
  };

  const handleRevertTask = async () => {
    await updateDoc(doc(db, 'tasks', task.id), { status: 'taget' });
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim() || !authorInput.trim()) return;

    const newComment: TaskComment = {
      id: Math.random().toString(36).slice(2, 11),
      text: commentInput.trim(),
      authorName: authorInput.trim(),
      createdAt: new Date().toISOString(),
    };

    const currentComments = task.comments || [];
    await updateDoc(doc(db, 'tasks', task.id), {
      comments: [...currentComments, newComment],
    });
    setCommentInput('');
  };

  const handleDeleteTask = async () => {
    if (confirmDelete) {
      await deleteDoc(doc(db, 'tasks', task.id));
      setConfirmDelete(false);
    } else {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 5000);
    }
  };

  const handleStartEditing = () => {
    setEditTitle(task.title);
    setEditDescription(task.description || '');
    setEditStartTime(task.startTime || '');
    setEditEndTime(task.endTime || '');
    setEditMaxHelpers(task.maxHelpers?.toString() || '');
    setSaveError('');
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!editTitle.trim()) return;
    setSaveError('');
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        title: editTitle.trim(),
        description: editDescription,
        startTime: editStartTime,
        endTime: editEndTime,
        maxHelpers: editMaxHelpers ? parseInt(editMaxHelpers, 10) : null,
      });
      setIsEditing(false);
    } catch (err) {
      console.error(err);
      setSaveError('Der opstod en fejl ved gem. Prøv igen.');
    }
  };

  if (isEditing) {
    return (
      <div className="bg-white border border-blue-400 rounded-xl p-4 space-y-3">
        <input
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm font-semibold focus:ring-2 focus:ring-blue-600 outline-none"
          placeholder="Opgavetitel"
        />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <input
            type="time"
            value={editStartTime}
            onChange={(e) => setEditStartTime(e.target.value)}
            className="border-slate-300 border rounded-lg px-3 py-1.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
            title="Starttidspunkt"
          />
          <input
            type="time"
            value={editEndTime}
            onChange={(e) => setEditEndTime(e.target.value)}
            className="border-slate-300 border rounded-lg px-3 py-1.5 text-sm focus:ring-2 focus:ring-blue-600 outline-none"
            title="Sluttidspunkt"
          />
          <input
            type="number"
            min="1"
            placeholder="Max pers."
            value={editMaxHelpers}
            onChange={(e) => setEditMaxHelpers(e.target.value)}
            className="border-slate-300 border rounded-lg px-3 py-1.5 text-sm tabular-nums focus:ring-2 focus:ring-blue-600 outline-none col-span-2 sm:col-span-1"
          />
        </div>
        <textarea
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          className="w-full border-slate-300 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-600 outline-none resize-none"
          placeholder="Beskrivelse (valgfri)"
          rows={2}
        />
        {saveError && <p className="text-xs text-red-600 font-medium">{saveError}</p>}
        <div className="flex justify-end gap-2 text-sm pt-1">
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
          >
            <X className="w-4 h-4" /> Annuller
          </button>
          <button
            type="button"
            onClick={handleSaveEdit}
            className="px-4 py-1.5 bg-blue-800 text-white font-semibold rounded-lg hover:bg-blue-900 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-4 h-4" /> Gem
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'border rounded-xl p-4 transition-colors',
        currentStatus === 'udført'
          ? 'bg-slate-50 border-slate-200'
          : 'bg-white border-slate-200'
      )}
    >
      <div className="flex justify-between items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h4
              className={cn(
                'font-bold text-base',
                currentStatus === 'udført' ? 'text-slate-500 line-through' : 'text-slate-900'
              )}
            >
              {task.title}
            </h4>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
              {currentStatus === 'udført' && (
                <span className="text-green-700 font-semibold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Udført
                </span>
              )}
              {assigneesList.length === 0 && currentStatus !== 'udført' && (
                <span className="text-amber-700 font-semibold">Ledig</span>
              )}
              {(task.startTime || task.endTime) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {task.startTime || '?'}
                    {task.endTime ? `–${task.endTime}` : ''}
                  </span>
                </>
              )}
              {task.maxHelpers != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {assigneesList.length} / {task.maxHelpers} pers.
                  </span>
                </>
              )}
            </div>
          </div>

          {visibleDescription && (
            <p className="text-xs text-slate-600 mt-1.5 whitespace-pre-wrap leading-relaxed">
              {visibleDescription}
            </p>
          )}
        </div>

        {isAdmin && (
          <div className="flex gap-1 shrink-0">
            {onMoveUp && onMoveDown && (
              <>
                <button
                  type="button"
                  onClick={onMoveUp}
                  disabled={disableMoveUp}
                  className={cn(
                    'p-1 rounded transition-colors',
                    disableMoveUp
                      ? 'text-slate-200 cursor-not-allowed'
                      : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer'
                  )}
                  title="Flyt op"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onMoveDown}
                  disabled={disableMoveDown}
                  className={cn(
                    'p-1 rounded transition-colors mr-1',
                    disableMoveDown
                      ? 'text-slate-200 cursor-not-allowed'
                      : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer'
                  )}
                  title="Flyt ned"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleStartEditing}
              className="text-slate-400 hover:text-blue-700 transition-colors p-1 rounded hover:bg-blue-50 cursor-pointer"
              title="Rediger opgave"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleDeleteTask}
              className={cn(
                'transition-colors p-1 rounded cursor-pointer',
                confirmDelete ? 'bg-red-600 text-white px-2' : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
              )}
              title="Slet opgave"
            >
              {confirmDelete ? <span className="text-xs font-bold">Slet?</span> : <Trash2 className="w-4 h-4" />}
            </button>
          </div>
        )}
      </div>

      {/* Assignees & Actions */}
      <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {assigneesList.length > 0 ? (
            assigneesList.map((name, idx) => (
              <div
                key={idx}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold',
                  currentStatus === 'udført'
                    ? 'text-slate-600 bg-slate-100'
                    : 'text-blue-900 bg-blue-50'
                )}
              >
                <User className="w-3.5 h-3.5 text-blue-700" />
                <span>{name}</span>
                {currentStatus !== 'udført' && isAdmin && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleReleaseAssignee(name);
                    }}
                    className={cn(
                      'ml-1 rounded px-1 transition-colors cursor-pointer',
                      confirmRemoveName === name
                        ? 'bg-red-600 text-white font-bold'
                        : 'text-slate-400 hover:text-red-600'
                    )}
                    title={confirmRemoveName === name ? 'Klik igen for at fjerne' : 'Fjern person'}
                  >
                    {confirmRemoveName === name ? 'Fjern?' : <X className="w-3 h-3" />}
                  </button>
                )}
              </div>
            ))
          ) : (
            <span className="text-xs text-slate-500 italic">Ingen tildelt endnu</span>
          )}
        </div>

        <div className="flex items-center flex-wrap gap-2 ml-auto">
          {canTakeMore && currentStatus !== 'udført' && !isTaking && isAdmin && (
            <button
              type="button"
              onClick={() => setIsTaking(true)}
              className="bg-yellow-400 hover:bg-yellow-500 text-blue-950 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Tildel person
            </button>
          )}

          {canTakeMore && currentStatus !== 'udført' && !isAdmin && !shiftDisableSelfSignup && onOpenShiftSignup && (
            <button
              type="button"
              onClick={onOpenShiftSignup}
              className="bg-yellow-400 hover:bg-yellow-500 text-blue-950 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Tilmeld
            </button>
          )}

          {isAdmin && assigneesList.length > 0 && currentStatus === 'taget' && (
            <button
              type="button"
              onClick={handleCompleteTask}
              className="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Markér udført
            </button>
          )}

          {isAdmin && currentStatus === 'udført' && (
            <button
              type="button"
              onClick={handleRevertTask}
              className="text-slate-600 hover:text-blue-700 text-xs font-semibold px-2 py-1 cursor-pointer"
            >
              Fortryd
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowComments(!showComments)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-700 px-2 py-1 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {task.comments?.length || 0}
          </button>
        </div>
      </div>

      {isTaking && currentStatus !== 'udført' && (
        <form onSubmit={handleTakeTask} className="flex gap-2 mt-3">
          <input
            type="text"
            autoFocus
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Indtast navn..."
            className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-600 outline-none"
            required
          />
          <button
            type="submit"
            className="bg-blue-800 hover:bg-blue-900 text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          >
            Gem
          </button>
          <button
            type="button"
            onClick={() => setIsTaking(false)}
            className="text-slate-600 text-xs px-2.5 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            Annuller
          </button>
        </form>
      )}

      {showComments && (
        <div className="mt-3 pt-3 border-t border-slate-100 space-y-3">
          <div className="space-y-2">
            {task.comments?.map((c) => (
              <div key={c.id} className="bg-slate-50 rounded-lg p-2.5 text-xs border border-slate-200/70">
                <div className="flex justify-between items-start mb-1 gap-2">
                  <span className="font-bold text-slate-800">{c.authorName}</span>
                  <span className="text-slate-400 whitespace-nowrap tabular-nums">
                    {new Date(c.createdAt).toLocaleDateString('da-DK', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-slate-700">{c.text}</p>
              </div>
            ))}
            {(!task.comments || task.comments.length === 0) && (
              <p className="text-xs text-slate-400 italic">Ingen kommentarer endnu.</p>
            )}
          </div>

          <form onSubmit={handleAddComment} className="space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <input
              type="text"
              value={authorInput}
              onChange={(e) => setAuthorInput(e.target.value)}
              placeholder="Dit navn"
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-600 outline-none"
              required
            />
            <textarea
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              placeholder="Skriv kommentar..."
              rows={2}
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-600 outline-none resize-none"
              required
            />
            <button
              type="submit"
              className="w-full bg-blue-800 hover:bg-blue-900 text-white py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Send kommentar
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
