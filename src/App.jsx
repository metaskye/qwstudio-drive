import React, { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import { 
  Folder, Image as ImageIcon, Film, Music, FileText, 
  Plus, X, Lock, Download, LogOut, Trash2, GripHorizontal 
} from 'lucide-react';
import mammoth from 'mammoth'; // Added mammoth for Word docs
import FieldNotebook from './FieldNotebook'; // Added the Field Notebook component
import * as tus from 'tus-js-client'; // Added tus for resumable uploads

export default function App() {
  // --- AUTH STATE ---
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState('');

  // --- APP STATE ---
  const [activeTab, setActiveTab] = useState('photo-drop');
  const [files, setFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);

  // --- 2D RESIZING STATE ---
  const [previewWidth, setPreviewWidth] = useState(384); 
  const [previewHeight, setPreviewHeight] = useState(250); 
  const [isResizingX, setIsResizingX] = useState(false);
  const [isResizingY, setIsResizingY] = useState(false);
  
// --- DOC PREVIEW STATE ---
  const [docHTML, setDocHTML] = useState('');
  const [docText, setDocText] = useState(''); // Added for TXT files

  // --- SUITE ROUTING STATE ---
  const [currentApp, setCurrentApp] = useState('drive');

  // --- AUTH LOGIC ---
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    
    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setAuthError('Account created! You are now logged in.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (error) {
      setAuthError(error.message);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  // --- RESIZER LOGIC ---
  useEffect(() => {
    const handleMouseMove = (e) => {
      if (isResizingX) {
        const newWidth = window.innerWidth - e.clientX;
        if (newWidth > 300 && newWidth < window.innerWidth * 0.8) setPreviewWidth(newWidth);
      }
      if (isResizingY) {
        setPreviewHeight(prev => Math.max(150, prev + e.movementY));
      }
    };
    const handleMouseUp = () => { setIsResizingX(false); setIsResizingY(false); };
    
    if (isResizingX || isResizingY) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingX, isResizingY]);

  // --- THE FETCH LOGIC ---
  useEffect(() => {
    if (session) {
      fetchVaultFiles(activeTab);
      setSelectedFile(null);
    }
  }, [session, activeTab]);

  const fetchVaultFiles = async (tabToFetch) => {
    const { data, error } = await supabase.storage.from(tabToFetch).list();
    if (error) {
      console.error('Error fetching files:', error);
    } else {
      const cleanData = data.filter(file => file.name !== '.emptyFolderPlaceholder');
      cleanData.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setFiles(cleanData);
    }
  };

  // --- DELETE LOGIC ---
  const handleDelete = async () => {
    if (!selectedFile || !window.confirm("Delete this file permanently?")) return;
    
    const { error } = await supabase.storage.from(activeTab).remove([selectedFile.name]);
    if (!error) {
      setSelectedFile(null);
      fetchVaultFiles(activeTab);
    } else {
      alert("Error deleting file: " + error.message);
    }
  };

  // --- THE AUTO-ROUTER LOGIC ---
  const getTargetBucket = (file) => {
    if (file.type.startsWith('image/')) return 'photo-drop';
    if (file.type.startsWith('video/')) return 'video-drop';
    if (file.type.startsWith('audio/')) return 'audio-drop';
    return 'doc-drop';
  };

  // --- THE UPLOAD LOGIC (TUS PROTOCOL) ---
  const handleUploadSubmit = async () => {
    if (!uploadFile) return;
    setIsUploading(true);
    setStatusMessage('Initializing TUS protocol...');

    const fileExt = uploadFile.name.split('.').pop().toLowerCase();
    const randomString = Math.random().toString(36).substring(2, 9);
    const uniqueFileName = `${Date.now()}-${randomString}.${fileExt}`;
    const targetBucket = getTargetBucket(uploadFile);

    // 1. Get the secure session token required by Supabase TUS
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setStatusMessage('Auth Error: Please log in again.');
      setIsUploading(false);
      return;
    }

    // 2. Configure the Resumable Upload
    const upload = new tus.Upload(uploadFile, {
      // NOTE: Make sure your env variable matches what you used in supabaseClient.js
      endpoint: `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/upload/resumable`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: {
        authorization: `Bearer ${session.access_token}`,
        'x-upsert': 'true', 
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true, 
      metadata: {
        bucketName: targetBucket,
        objectName: uniqueFileName,
        contentType: uploadFile.type,
      },
      chunkSize: 6 * 1024 * 1024, // Supabase currently requires chunks to be exactly 6MB
      onError: function(error) {
        setStatusMessage(`Upload failed: ${error.message}`);
        setTimeout(() => setIsUploading(false), 4000);
      },
      onProgress: function(bytesUploaded, bytesTotal) {
        // This gives you a live percentage stream!
        const percentage = ((bytesUploaded / bytesTotal) * 100).toFixed(1);
        setStatusMessage(`Uploading... ${percentage}%`);
      },
      onSuccess: async function() {
        setStatusMessage('Upload Complete!');
        setUploadFile(null);
        
        setActiveTab(targetBucket); 
        await fetchVaultFiles(targetBucket);
        
        setTimeout(() => {
          setIsUploading(false);
          setStatusMessage('');
        }, 1500);
      }
    });

    // 3. Check for previous interrupted uploads and resume if found
    upload.findPreviousUploads().then(function (previousUploads) {
      if (previousUploads.length) {
        upload.resumeFromPreviousUpload(previousUploads[0]);
      }
      upload.start();
    });
  };

  // --- DIRECT DOWNLOAD LOGIC ---
  const triggerDownload = async (fileName) => {
    const url = getFileUrl(fileName);
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (err) {
      console.error("Download failed", err);
    }
  };

// --- HELPERS ---
  const getFileUrl = (fileName) => {
    const { data } = supabase.storage.from(activeTab).getPublicUrl(fileName);
    return data.publicUrl;
  };

// --- DOCUMENT PREVIEW RENDERER ---
  useEffect(() => {
    if (selectedFile && activeTab === 'doc-drop') {
      const url = getFileUrl(selectedFile.name);
      const ext = selectedFile.name.split('.').pop().toLowerCase();
      
      // Reset states
      setDocHTML('');
      setDocText('');
      
      if (ext === 'docx') {
        fetch(url)
          .then(res => res.arrayBuffer())
          .then(ab => mammoth.convertToHtml({ arrayBuffer: ab }))
          .then(result => setDocHTML(result.value))
          .catch(() => setDocHTML('Render Error'));
      } else if (ext === 'txt') {
        // --- ADDED: TXT FETCH LOGIC ---
        fetch(url)
          .then(res => res.text())
          .then(text => setDocText(text))
          .catch(() => setDocText('Error rendering text file.'));
      }
    }
  }, [selectedFile, activeTab]);

  // --- RENDER: LOGIN/SIGNUP SCREEN ---
  if (!session) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center p-4 font-mono">
        <div className="max-w-sm w-full bg-black border border-zinc-800 p-8 space-y-6">
          <div className="flex justify-center"><Lock className="text-zinc-500 w-8 h-8" /></div>
          <div className="text-center space-y-2">
            <h1 className="text-xl font-bold tracking-widest text-zinc-100 uppercase">QW STUDIO SUITE</h1>
            <p className="text-xs text-zinc-500">Secure access required.</p>
          </div>
          
          <form onSubmit={handleAuth} className="space-y-4">
            <input 
              type="email" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="EMAIL ADDRESS"
              required
              className="w-full bg-zinc-900 border border-zinc-700 text-zinc-100 px-4 py-3 text-center tracking-widest focus:outline-none focus:border-zinc-400 text-sm"
            />
            <input 
              type="password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="PASSWORD"
              required
              className="w-full bg-zinc-900 border border-zinc-700 text-zinc-100 px-4 py-3 text-center tracking-widest focus:outline-none focus:border-zinc-400 text-sm"
            />
            
            {authError && <p className="text-red-400 text-xs text-center">{authError}</p>}
            
            <button type="submit" className="w-full bg-zinc-100 text-black font-bold py-3 hover:bg-white transition-colors">
              {isSignUp ? 'CREATE ACCOUNT' : 'ENTER SUITE'}
            </button>
          </form>

          <div className="text-center mt-4">
            <button onClick={() => {setIsSignUp(!isSignUp); setAuthError('');}} className="text-xs text-zinc-500 hover:text-white transition-colors border-b border-transparent hover:border-white pb-1">
              {isSignUp ? 'Already have an account? Log in.' : 'Need access? Sign up here.'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDER: THE SUITE DASHBOARD ---
  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100 font-sans overflow-hidden">
      
      {/* 1. THE SUITE NAVIGATOR */}
    <div className="w-20 border-r border-zinc-900 bg-black flex flex-col items-center py-8 space-y-8 flex-shrink-0 z-50">
      {/* --- MODIFIED LOGO BLOCK --- */}
      <div className="w-10 h-10 rounded-sm overflow-hidden flex items-center justify-center flex-shrink-0 bg-zinc-900">
          <img 
            src="/logo.png"
            alt="Studio Logo" 
            className="w-full h-full object-cover"
          />
      </div>

         <div className="flex flex-col space-y-6 w-full px-4 mt-8">
            <button 
              onClick={() => setCurrentApp('drive')} 
              className={`p-4 rounded-xl flex justify-center transition-all ${currentApp === 'drive' ? 'bg-zinc-800 text-white' : 'text-zinc-600 hover:text-zinc-300'}`}
              title="Quantum Drive"
            >
              <Folder className="w-6 h-6" />
            </button>
            <button 
              onClick={() => setCurrentApp('notebook')} 
              className={`p-4 rounded-xl flex justify-center transition-all ${currentApp === 'notebook' ? 'bg-zinc-800 text-white' : 'text-zinc-600 hover:text-zinc-300'}`}
              title="Field Notebook"
            >
              <FileText className="w-6 h-6" />
            </button>
         </div>
      </div>

      {/* 2. THE CONDITIONAL ROUTER */}
      {currentApp === 'notebook' ? (
        
        /* RENDER THE NOTEBOOK */
        <FieldNotebook session={session} onBack={() => setCurrentApp('drive')} />
        
      ) : (

        /* RENDER THE EXISTING DRIVE */
        <div className="flex-1 flex overflow-hidden">
          
          {/* DRIVE SIDEBAR */}
          <div className="w-64 border-r border-zinc-800 bg-black flex flex-col flex-shrink-0">
            <div className="p-6 flex flex-col h-full">
              <h1 className="text-lg font-bold tracking-wider uppercase mb-8 text-center w-full">QUANTUM WOMB STUDIO SUITE</h1>
              
              <button onClick={() => setIsUploading(true)} className="w-full flex items-center justify-center space-x-2 bg-white text-black py-3 rounded-lg font-medium hover:bg-zinc-200 transition-colors mb-8">
                <Plus className="w-5 h-5" />
                <span>New Upload</span>
              </button>

              <div className="space-y-2 text-sm font-medium flex-1">
                <button onClick={() => setActiveTab('photo-drop')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${activeTab === 'photo-drop' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>
                  <ImageIcon className="w-5 h-5" /> <span>Photos</span>
                </button>
                <button onClick={() => setActiveTab('video-drop')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${activeTab === 'video-drop' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>
                  <Film className="w-5 h-5" /> <span>Videos</span>
                </button>
                <button onClick={() => setActiveTab('audio-drop')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${activeTab === 'audio-drop' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>
                  <Music className="w-5 h-5" /> <span>Audio</span>
                </button>
                <button onClick={() => setActiveTab('doc-drop')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${activeTab === 'doc-drop' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>
                  <FileText className="w-5 h-5" /> <span>Documents</span>
                </button>
              </div>

              <div className="mt-auto border-t border-zinc-800 pt-4">
                <p className="text-xs text-zinc-600 truncate mb-4 px-2">{session.user.email}</p>
                <button onClick={handleLogout} className="w-full flex items-center space-x-3 px-4 py-2 rounded-lg text-sm font-medium text-red-400 hover:bg-zinc-900 transition-colors">
                  <LogOut className="w-5 h-5" /> <span>Disconnect</span>
                </button>
              </div>
            </div>
          </div>

          {/* DRIVE MAIN CONTENT AREA */}
          <div className={`flex-1 flex overflow-hidden ${(isResizingX || isResizingY) ? 'select-none' : ''}`}>
            
            {/* THE FILE GRID */}
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-8 border-b border-zinc-800 flex justify-between items-center flex-shrink-0">
                <h2 className="text-2xl font-semibold capitalize">
                  {activeTab === 'doc-drop' ? 'Documents' : activeTab.replace('-drop', 's')}
                </h2>
                <span className="text-sm text-zinc-500">{files.length} items</span>
              </div>

              <div className="flex-1 overflow-y-auto p-8">
                {files.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-zinc-600">
                    <Folder className="w-16 h-16 mb-4 opacity-50" />
                    <p>This vault is currently empty.</p>
                  </div>
                ) : (
                  <div className={`grid gap-6 ${selectedFile ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 md:grid-cols-4 lg:grid-cols-5'}`}>
                    {files.map((file) => (
                      <div key={file.id} onClick={() => setSelectedFile(file)} className={`group border rounded-xl p-4 transition-colors cursor-pointer flex flex-col ${selectedFile?.name === file.name ? 'bg-zinc-800 border-zinc-400' : 'bg-zinc-900 border-zinc-800 hover:border-zinc-500'}`}>
                        <div className="h-24 flex items-center justify-center text-zinc-700 group-hover:text-zinc-400 transition-colors overflow-hidden rounded-lg bg-black/50">
                          {activeTab === 'photo-drop' ? (
                             <img src={getFileUrl(file.name)} alt={file.name} className="object-cover w-full h-full opacity-70 group-hover:opacity-100 transition-opacity" />
                          ) : (
                            <>
                              {activeTab === 'video-drop' && <Film className="w-10 h-10" />}
                              {activeTab === 'audio-drop' && <Music className="w-10 h-10" />}
                              {activeTab === 'doc-drop' && <FileText className="w-10 h-10" />}
                            </>
                          )}
                        </div>
                        <div className="mt-4 truncate text-sm font-medium">{file.name}</div>
                        <div className="text-xs text-zinc-500 mt-1">
                          {file.metadata?.size ? (file.metadata.size / 1024 / 1024).toFixed(2) : '0.00'} MB
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* THE PREVIEW PANEL & X-AXIS RESIZER */}
            {selectedFile && (
              <>
                <div 
                  onMouseDown={() => setIsResizingX(true)} 
                  className="w-1.5 hover:w-2 bg-zinc-900 hover:bg-zinc-600 cursor-col-resize transition-all z-20 flex-shrink-0" 
                />

                <div style={{ width: `${previewWidth}px` }} className="border-l border-zinc-800 bg-zinc-900/50 flex flex-col flex-shrink-0 relative">
                  <div className="p-4 border-b border-zinc-800 flex justify-between items-center bg-black/20">
                    <h3 className="font-semibold truncate pr-4 text-sm text-zinc-300">File Preview</h3>
                    <button onClick={() => setSelectedFile(null)} className="text-zinc-500 hover:text-white p-1 rounded-md hover:bg-zinc-800 transition-colors">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  
                  <div className="flex-1 overflow-y-auto p-6 flex flex-col">
                    <div style={{ height: `${previewHeight}px` }} className="bg-black rounded-lg overflow-hidden border border-zinc-800 flex items-center justify-center mb-2">
                      {activeTab === 'photo-drop' && <img src={getFileUrl(selectedFile.name)} alt={selectedFile.name} className="max-w-full h-full object-contain" />}
                      {activeTab === 'video-drop' && (
                        <video 
                          src={getFileUrl(selectedFile.name)} 
                          controls 
                          preload="metadata" /* Prevents the browser from downloading the 4K file into RAM until you hit play */
                          className="w-full h-full object-contain bg-black" 
                        />
                      )}
                      {activeTab === 'audio-drop' && <audio src={getFileUrl(selectedFile.name)} controls className="w-full mt-4" />}
                      
                      {activeTab === 'doc-drop' && (
                        <div className="w-full h-full overflow-auto bg-white text-black text-left">
                          {selectedFile.name.toLowerCase().endsWith('.pdf') ? (
                            <iframe src={getFileUrl(selectedFile.name)} className="w-full h-full border-none" />
                          ) : selectedFile.name.toLowerCase().endsWith('.txt') ? (
                            /* --- ADDED: TXT RENDER BLOCK --- */
                            <pre className="p-6 text-sm font-mono whitespace-pre-wrap leading-relaxed text-zinc-900">{docText || 'Loading text...'}</pre>
                          ) : docHTML ? (
                            <div className="p-6 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: docHTML }} />
                          ) : (
                            <div className="flex flex-col items-center justify-center h-full text-zinc-400 py-12">
                              <FileText className="w-16 h-16 mb-2 opacity-30" />
                              <p className="text-xs">Preview unavailable for this format</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div 
                      onMouseDown={() => setIsResizingY(true)} 
                      className="h-6 w-full flex items-center justify-center cursor-row-resize hover:bg-zinc-800 transition-colors mb-4 rounded-lg text-zinc-600 hover:text-zinc-400"
                    >
                      <GripHorizontal className="w-5 h-5" />
                    </div>

                    <div className="space-y-4">
                      <div><p className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Filename</p><p className="text-sm font-medium break-all">{selectedFile.name}</p></div>
                      <div><p className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Size</p><p className="text-sm">{selectedFile.metadata?.size ? (selectedFile.metadata.size / 1024 / 1024).toFixed(2) : 'Processing...'} MB</p></div>
                      <div><p className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Uploaded</p><p className="text-sm">{selectedFile.created_at ? new Date(selectedFile.created_at).toLocaleString() : 'Unknown'}</p></div>
                      
                      <div className="pt-6 mt-auto flex space-x-3">
                        <button onClick={() => triggerDownload(selectedFile.name)} className="flex-1 flex items-center justify-center space-x-2 bg-zinc-100 text-black py-3 rounded-lg font-bold hover:bg-white transition-colors">
                          <Download className="w-5 h-5" /> <span>Download</span>
                        </button>
                        <button onClick={handleDelete} className="px-5 flex items-center justify-center bg-red-950/20 text-red-500 border border-red-900/50 rounded-lg hover:bg-red-900/40 transition-colors">
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* UPLOAD MODAL */}
      {isUploading && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 border border-zinc-700 w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="font-bold text-lg">Secure Upload</h3>
              <button onClick={() => setIsUploading(false)} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-zinc-500 mb-4">Files are automatically sorted into the correct vault.</p>
            <input type="file" onChange={(e) => setUploadFile(e.target.files[0])} className="w-full text-sm text-zinc-400 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-zinc-800 file:text-white hover:file:bg-zinc-700 mb-6" />
            <button onClick={handleUploadSubmit} className="w-full bg-white text-black font-bold py-3 rounded-lg hover:bg-zinc-200 transition-colors">
              {statusMessage || 'Confirm Upload'}
            </button>
          </div>
        </div>
      )}

    </div>
  );
}