import React, { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import CryptoJS from 'crypto-js';
import { Lock, Plus, Save, Trash2, ChevronLeft, Download } from 'lucide-react';

export default function FieldNotebook({ session, onBack }) {
  const [vaultKey, setVaultKey] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [keyError, setKeyError] = useState('');
  
  const [notes, setNotes] = useState([]);
  const [activeNote, setActiveNote] = useState(null);
  
  // Editor State
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false); // Track export status

  // --- ZERO KNOWLEDGE CRYPTO LOGIC ---
  const encrypt = (text) => CryptoJS.AES.encrypt(text, vaultKey).toString();
  
  const decrypt = (cipherText) => {
    try {
      const bytes = CryptoJS.AES.decrypt(cipherText, vaultKey);
      const decrypted = bytes.toString(CryptoJS.enc.Utf8);
      if (!decrypted) throw new Error("Invalid Key");
      return decrypted;
    } catch (e) {
      return null;
    }
  };

  // --- FETCH & DECRYPT ---
  const fetchNotes = async () => {
    const { data, error } = await supabase
      .from('secure_notes')
      .select('*')
      .order('updated_at', { ascending: false });

    if (!error && data) {
      const decryptedNotes = data.map(note => {
        const decTitle = decrypt(note.encrypted_title);
        const decContent = decrypt(note.encrypted_content);
        
        if (decTitle === null || decContent === null) {
          throw new Error("Decryption failed");
        }
        
        return { ...note, title: decTitle, content: decContent };
      });
      setNotes(decryptedNotes);
    }
  };

  const handleUnlock = async (e) => {
    e.preventDefault();
    setKeyError('');
    try {
      await fetchNotes(); 
      setIsUnlocked(true);
    } catch (err) {
      setKeyError('INVALID DECRYPTION KEY');
    }
  };

  // --- CRUD OPERATIONS ---
  const handleSave = async () => {
    if (!title.trim() && !content.trim()) return;
    setIsSaving(true);

    const encTitle = encrypt(title || 'Untitled Field Note');
    const encContent = encrypt(content);

    if (activeNote?.id) {
      await supabase.from('secure_notes')
        .update({ encrypted_title: encTitle, encrypted_content: encContent, updated_at: new Date() })
        .eq('id', activeNote.id);
    } else {
      const { data } = await supabase.from('secure_notes')
        .insert([{ user_id: session.user.id, encrypted_title: encTitle, encrypted_content: encContent }])
        .select();
      if (data) setActiveNote(data[0]);
    }
    
    await fetchNotes();
    setIsSaving(false);
  };

  const handleDelete = async (id) => {
    if (!window.confirm("PURGE NOTE PERMANENTLY?")) return;
    await supabase.from('secure_notes').delete().eq('id', id);
    if (activeNote?.id === id) createNewNote();
    await fetchNotes();
  };

  const createNewNote = () => {
    setActiveNote(null);
    setTitle('');
    setContent('');
  };

  const selectNote = (note) => {
    setActiveNote(note);
    setTitle(note.title);
    setContent(note.content);
  };

  // --- MODIFIED: EXPORT DIRECTLY TO DRIVE (doc-drop) ---
  const handleExport = async () => {
    if (!title.trim() && !content.trim()) return;
    setIsExporting(true);
    
    // Format the text for the output file
    const exportData = `=========================================\nTITLE: ${title.toUpperCase()}\n=========================================\n\n${content}`;
    
    // Create a Blob to act as the file
    const blob = new Blob([exportData], { type: 'text/plain' });
    
    // Clean up filename to prevent weird OS characters
    const safeTitle = title.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'field_log';
    const uniqueFileName = `${Date.now()}-${safeTitle}_export.txt`;
    
    // Push directly to the Quantum Drive (doc-drop bucket)
    const { error } = await supabase.storage
      .from('doc-drop')
      .upload(uniqueFileName, blob, { contentType: 'text/plain' });

    setIsExporting(false);

    if (error) {
      alert(`Export Failed: ${error.message}`);
    } else {
      // Small visual feedback without breaking the brutalist UI
      const originalTitle = title;
      setTitle('✓ EXPORTED TO DRIVE');
      setTimeout(() => setTitle(originalTitle), 2000);
    }
  };

  // --- UNLOCK GATE UI ---
  if (!isUnlocked) {
    return (
      <div className="flex-1 bg-zinc-950 flex flex-col items-center justify-center p-6 font-mono relative">
        <button onClick={onBack} className="absolute top-8 left-10 text-zinc-600 hover:text-white flex items-center space-x-2 text-[10px] uppercase tracking-widest transition-colors font-black">
          <ChevronLeft className="w-4 h-4" /> <span>Back to Drive</span>
        </button>
        <div className="max-w-sm w-full space-y-10">
          <div className="text-center">
            <Lock className="w-8 h-8 mx-auto text-zinc-700 mb-6" />
            <h1 className="text-2xl font-black tracking-tighter text-zinc-100 uppercase leading-none">ZERO-KNOWLEDGE<br/>NOTEBOOK</h1>
            <p className="text-[9px] text-zinc-600 mt-4 tracking-[0.2em] uppercase font-bold">Client-Side AES-256 Encryption</p>
          </div>
          <form onSubmit={handleUnlock} className="space-y-4">
            <input type="password" placeholder="ENTER PRIVATE VAULT KEY" value={vaultKey} onChange={e => setVaultKey(e.target.value)} required className="w-full bg-zinc-900 border border-zinc-800 px-5 py-4 text-zinc-100 outline-none focus:border-zinc-500 transition-all uppercase text-[10px] font-bold tracking-widest text-center" />
            <button type="submit" className="w-full bg-zinc-100 text-black font-black py-4 uppercase text-[10px] tracking-[0.3em] hover:bg-white transition-all shadow-xl active:scale-95">Decrypt Field Notes</button>
          </form>
          {keyError && <p className="text-red-500 text-[9px] text-center font-black uppercase tracking-widest">{keyError}</p>}
        </div>
      </div>
    );
  }

  // --- MAIN NOTEBOOK UI ---
  return (
    <div className="flex-1 flex bg-zinc-950 text-zinc-100 font-sans overflow-hidden border-l border-zinc-900">
      
      {/* NOTES LIST (LEFT COLUMN) */}
      <div className="w-72 border-r border-zinc-900 bg-black flex flex-col flex-shrink-0">
        <div className="p-6 flex flex-col space-y-6 border-b border-zinc-900">
          <button onClick={onBack} className="text-zinc-600 hover:text-white flex items-center space-x-2 text-[9px] uppercase tracking-widest transition-colors font-black w-fit">
            <ChevronLeft className="w-3 h-3" /> <span>Drive</span>
          </button>
          <div className="flex justify-between items-end">
            <h2 className="text-lg font-black tracking-tighter uppercase">FIELD NOTES</h2>
            <button onClick={createNewNote} className="text-zinc-500 hover:text-white transition-colors p-1 bg-zinc-900 hover:bg-zinc-800 rounded-md">
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
        
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-2">
          {notes.map(note => (
            <div key={note.id} onClick={() => selectNote(note)} className={`group p-4 cursor-pointer border transition-all flex flex-col ${activeNote?.id === note.id ? 'bg-zinc-900 border-zinc-700' : 'bg-black border-zinc-900 hover:border-zinc-800'}`}>
              <div className="flex justify-between items-start mb-2">
                <h3 className="text-[11px] font-black uppercase tracking-tight text-zinc-300 truncate pr-2">{note.title}</h3>
                <button onClick={(e) => { e.stopPropagation(); handleDelete(note.id); }} className="text-zinc-800 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <p className="text-[9px] font-mono text-zinc-600 truncate">{note.content || 'Empty transmission...'}</p>
            </div>
          ))}
          {notes.length === 0 && <p className="text-[9px] text-zinc-700 text-center mt-10 uppercase tracking-widest font-black">No Logs Found</p>}
        </div>
      </div>

      {/* EDITOR (RIGHT COLUMN) */}
      <div className="flex-1 flex flex-col bg-zinc-950 relative">
        <div className="px-10 py-6 flex justify-between items-center border-b border-zinc-900 bg-zinc-950/80 backdrop-blur-xl z-10">
          <span className="text-[9px] font-black uppercase tracking-[0.4em] text-zinc-600">Secure Notebook</span>
          
          {/* ACTION BUTTONS ROW */}
          <div className="flex items-center space-x-4">
            
            {/* EXPORT TO DRIVE BUTTON */}
            <button 
              onClick={handleExport} 
              disabled={isExporting || (!title.trim() && !content.trim())}
              className="flex items-center space-x-2 bg-transparent text-zinc-500 px-4 py-2.5 font-black uppercase text-[9px] tracking-[0.2em] hover:text-zinc-100 transition-all disabled:opacity-20"
            >
              <Download className="w-3 h-3" /> <span>{isExporting ? 'Uplinking...' : 'Export to Drive'}</span>
            </button>
            
            {/* SAVE BUTTON */}
            <button 
              onClick={handleSave} 
              className="flex items-center space-x-2 bg-zinc-100 text-black px-6 py-2.5 font-black uppercase text-[9px] tracking-[0.2em] hover:bg-white transition-all shadow-xl active:scale-95"
            >
              <Save className="w-3 h-3" /> <span>{isSaving ? 'Encrypting...' : 'Save'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-10 custom-scrollbar flex flex-col max-w-4xl mx-auto w-full">
          <input 
            type="text" 
            placeholder="LOG TITLE..." 
            value={title} 
            onChange={e => setTitle(e.target.value)} 
            className="w-full bg-transparent text-3xl font-black uppercase tracking-tighter text-zinc-100 outline-none placeholder-zinc-800 mb-8"
          />
          <textarea 
            placeholder="Begin secure transmission..." 
            value={content} 
            onChange={e => setContent(e.target.value)} 
            className="w-full flex-1 bg-transparent text-sm text-zinc-300 outline-none placeholder-zinc-800 resize-none font-mono leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
}