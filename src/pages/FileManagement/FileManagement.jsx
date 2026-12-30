// src/pages/FileManagement/FileManagement.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../../components/Header/Header';
import FileItem from '../TeacherPanel/components/FileItem/FileItem';
import TeacherNotes from '../../components/TeacherNotes/TeacherNotes';
import { db, storage } from '../../firebase';
import { 
  collection, 
  getDocs, 
  addDoc, 
  doc, 
  updateDoc, 
  deleteDoc,
  arrayUnion,
  arrayRemove 
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import styles from './FileManagement.module.css';

const FileManagement = () => {
  const [files, setFiles] = useState([]);
  const [showShareModal, setShowShareModal] = useState(false);
  const [currentFile, setCurrentFile] = useState(null);
  const [students, setStudents] = useState([]);
  const [selectedStudents, setSelectedStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Files | Notes (teacher-only progress notes live next to file sharing).
  const [activeSection, setActiveSection] = useState('files');
  const navigate = useNavigate();

  // Fetch files and students from Firebase
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        
        // Fetch files
        const filesSnapshot = await getDocs(collection(db, 'files'));
        const filesData = filesSnapshot.docs.map(doc => ({ 
          id: doc.id, 
          ...doc.data() 
        }));
        setFiles(filesData);

        // Fetch students
        const studentsSnapshot = await getDocs(collection(db, 'students'));
        const studentsData = studentsSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        setStudents(studentsData);
        
        setLoading(false);
      } catch (err) {
        console.error("Error fetching data:", err);
        setError("Failed to load data. Please check permissions.");
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      // Upload to Firebase Storage
      const storageRef = ref(storage, `materials/${Date.now()}_${file.name}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      
      // Add to Firestore
      const fileDoc = {
        name: file.name,
        url,
        sharedWith: [],
        createdAt: new Date().toISOString(),
        size: file.size,
        type: file.type
      };
      
      const docRef = await addDoc(collection(db, 'files'), fileDoc);
      setFiles(prev => [...prev, { id: docRef.id, ...fileDoc }]);
      
    } catch (err) {
      console.error("Upload error:", err);
      setError("Failed to upload file");
    }
  };

  const handleShareFile = async () => {
    if (!currentFile) return;
    
    try {
      // Update in Firestore
      await updateDoc(doc(db, 'files', currentFile.id), { 
        sharedWith: selectedStudents 
      });
      
      // Update local state
      setFiles(files.map(file => 
        file.id === currentFile.id 
          ? { ...file, sharedWith: selectedStudents } 
          : file
      ));
      
      setShowShareModal(false);
      setCurrentFile(null);
      setSelectedStudents([]);
      
    } catch (err) {
      console.error("Share error:", err);
      setError("Failed to share file");
    }
  };

  const handleDeleteFile = async (fileId) => {
    try {
      const file = files.find(f => f.id === fileId);
      
      // Delete from Storage
      if (file && file.url) {
        const fileRef = ref(storage, file.url);
        await deleteObject(fileRef).catch(err => {
          console.warn("Storage delete error:", err);
        });
      }
      
      // Delete from Firestore
      await deleteDoc(doc(db, 'files', fileId));
      setFiles(files.filter(file => file.id !== fileId));
      
    } catch (err) {
      console.error("Delete error:", err);
      setError("Failed to delete file");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header showBackButton backUrl="/teacher-landing" title="Manage Files" />
        <div className="flex-grow flex items-center justify-center">
          <div className="text-white">Loading files...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header showBackButton backUrl="/teacher-landing" title="Manage Files" />
      
      <main className="flex-grow app-main app-main--tall pb-4 px-3 sm:px-4">
        {error && (
          <div className="bg-red-500 text-white p-3 rounded mb-4">
            {error}
            <button 
              onClick={() => setError(null)} 
              className="tap-target ml-2 float-right inline-flex items-center justify-center"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        <div className={`${styles.sectionTabs} mb-4`} role="tablist" aria-label="Files and notes">
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'files'}
            className={`${styles.sectionTab} ${activeSection === 'files' ? styles.sectionTabActive : ''}`}
            onClick={() => setActiveSection('files')}
          >
            <i className="ri-folder-2-line mr-2" aria-hidden="true"></i> Files
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'notes'}
            className={`${styles.sectionTab} ${activeSection === 'notes' ? styles.sectionTabActive : ''}`}
            onClick={() => setActiveSection('notes')}
          >
            <i className="ri-sticky-note-line mr-2" aria-hidden="true"></i> Notes
          </button>
        </div>

        {activeSection === 'notes' && (
          <div className={`${styles.panelSection} p-4`}>
            <TeacherNotes students={students} />
          </div>
        )}

        {activeSection === 'files' && (
        <>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label htmlFor="fileInput" className="tap-target bg-amber-600 hover:bg-amber-700 text-white py-2 px-4 rounded-lg flex items-center cursor-pointer">
            <i className="ri-upload-line mr-2"></i> Upload File
          </label>
          <input 
            type="file" 
            id="fileInput" 
            className="hidden" 
            onChange={handleFileUpload}
          />
        </div>

        <div className={`${styles.panelSection} p-4`}>
          <div className="overflow-y-auto max-h-[calc(100vh-180px)]">
            {files.length === 0 ? (
              <div className="text-gray-400 text-center py-8">
                No files uploaded yet. Click "Upload File" to add materials.
              </div>
            ) : (
              <div className="space-y-2">
                {files.map(file => (
                  <FileItem
                    key={file.id}
                    file={file}
                    onShare={() => {
                      setCurrentFile(file);
                      setSelectedStudents(file.sharedWith || []);
                      setShowShareModal(true);
                    }}
                    onDelete={() => handleDeleteFile(file.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        </>
        )}

        {/* Share Modal */}
        {showShareModal && currentFile && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto">
            <div className={`${styles.panelSection} p-4 sm:p-6 max-w-md w-full max-h-[90vh] overflow-y-auto`}>
              <h3 className="text-white text-xl mb-4">Share "{currentFile.name}"</h3>
              <div className="space-y-4">
                <div className="max-h-60 overflow-y-auto min-h-[44px]">
                  {students.map(student => (
                    <div 
                      key={student.id} 
                      className="flex items-center gap-2 min-h-[48px] p-2 hover:bg-black hover:bg-opacity-20 rounded cursor-pointer"
                      onClick={() => {
                        if (selectedStudents.includes(student.id)) {
                          setSelectedStudents(selectedStudents.filter(id => id !== student.id));
                        } else {
                          setSelectedStudents([...selectedStudents, student.id]);
                        }
                      }}
                    >
                      <input 
                        type="checkbox" 
                        checked={selectedStudents.includes(student.id)}
                        readOnly
                        className="mr-3"
                      />
                      <span className="text-white">{student.name}</span>
                    </div>
                  ))}
                </div>
                <div className="flex space-x-2">
                  <button 
                    onClick={() => {
                      setShowShareModal(false);
                      setCurrentFile(null);
                      setSelectedStudents([]);
                    }}
                    className="tap-target bg-gray-600 text-white py-2 px-4 rounded-lg flex-1"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleShareFile}
                    className="tap-target bg-amber-600 text-white py-2 px-4 rounded-lg flex-1"
                  >
                    Share
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default FileManagement;