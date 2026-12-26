// src/pages/StudentPanel/components/FileViewer/FileViewer.jsx
//
// File viewer with offline support (item 7).
//
// Opening a file runs the "download once, open from local" flow through
// useOfflineFileUrl: if the blob is in IndexedDB it is opened straight from
// local storage with no network request, otherwise it is downloaded, stored and
// then opened from the stored copy. The remote URL stays as a fallback so a
// file never fails to open just because caching was impossible (CORS, storage
// full, first offline visit).
//
// Nothing here writes to Firestore or touches the upload/sharing flow.

import React, { useState } from 'react';
import useOfflineFileUrl from '../../../../hooks/useOfflineFileUrl';
import styles from './FileViewer.module.css';

const FileViewer = ({ file, isMobile = false, isFullscreen = false, onClose }) => {
  const [fitMode, setFitMode] = useState('vertical');
  const { url: fileUrl, status, fromCache } = useOfflineFileUrl(file);

  const getFileType = () => (file?.name ? file.name.split('.').pop().toLowerCase() : '');

  const toggleFitMode = () => {
    setFitMode(fitMode === 'vertical' ? 'horizontal' : 'vertical');
  };

  const handleScreenClick = (e) => {
    if (isFullscreen) {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickY = e.clientY - rect.top;

      // Check if click was on the back button area (below header)
      const isBackButtonClick =
        e.clientX < rect.left + 80 && // Button area width
        clickY > 50 && clickY < 90; // Button area (50px to 90px from top)

      if (isBackButtonClick) {
        onClose && onClose();
      }
      // Check if click was in view area (below back button area)
      else if (clickY >= 90) {
        // Toggle fit mode only for non-PDF files
        if (getFileType() !== 'pdf') toggleFitMode();
      }
      // Clicks in header area (0-50px) do nothing
    }
  };

  const renderFileContent = () => {
    if (status === 'loading') {
      return (
        <div className={styles.statusWrap}>
          <div className={styles.spinner}></div>
          <p>Preparing file…</p>
          <p className={styles.statusHint}>Saving a copy for offline use</p>
        </div>
      );
    }

    if (!fileUrl) {
      return (
        <div className={styles.statusWrap}>
          <i className="ri-file-warning-line"></i>
          <p>File not available</p>
          <p className={styles.statusHint}>Open it once while online to keep a copy on this device.</p>
        </div>
      );
    }

    switch (getFileType()) {
      case 'pdf':
        return <iframe src={fileUrl} className={styles.fileFrame} title={file.name} />;
      case 'jpg':
      case 'jpeg':
      case 'png':
      case 'gif':
      case 'webp':
        return (
          <img
            src={fileUrl}
            alt={file.name}
            className={`${styles.imageViewer} ${isFullscreen && fitMode === 'horizontal' ? styles.fitHorizontal : ''}`}
          />
        );
      default:
        return (
          <div className={styles.statusWrap}>
            <p>File type not supported for preview</p>
            <a className={styles.openLink} href={fileUrl} target="_blank" rel="noopener noreferrer">
              Open file
            </a>
          </div>
        );
    }
  };

  const isPdf = getFileType() === 'pdf';

  return (
    <div className={styles.fileViewer} onClick={handleScreenClick}>
      {isFullscreen && <div className={styles.backButton}>←</div>}
      <div className={styles.viewerContent}>
        {renderFileContent()}
      </div>

      {/* Status strip: offline availability + a manual open link (helpful on
          mobile, where PDFs are not rendered inline by Safari). */}
      <div className={styles.fileToolbar}>
        {fromCache && (
          <span
            className={styles.offlineBadge}
            title="This file is stored on your device and opens without a network connection"
          >
            <i className="ri-download-cloud-2-line"></i>
            {status === 'downloaded' ? 'Saved offline' : 'Available offline'}
          </span>
        )}
        {!fromCache && status === 'remote' && (
          <span className={styles.remoteBadge} title="Not cached on this device">
            <i className="ri-cloud-line"></i>
            Online
          </span>
        )}
        {fileUrl && (
          <a
            className={styles.openLink}
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={event => event.stopPropagation()}
          >
            {isPdf || isMobile ? 'Open' : 'Open in tab'}
          </a>
        )}
      </div>
    </div>
  );
};

export default FileViewer;
