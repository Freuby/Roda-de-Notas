import React, { useEffect, useState } from 'react';
import { Block } from '../types';
import { detectVideoEmbed } from '../lib/utils';
import { Play, ExternalLink, Camera } from 'lucide-react';

interface VideoBlockProps {
  block: Block;
  locked?: boolean;
  onUpdate: (patch: { url?: string; caption?: string }) => void;
}

export const VideoBlock: React.FC<VideoBlockProps> = ({ block, locked, onUpdate }) => {
  const content = block.content || {};
  const videoInfo = detectVideoEmbed(content.url);

  const [oembed, setOEmbed] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (videoInfo?.platform === 'instagram') {
      fetch(`https://www.instagram.com/oembed?url=${encodeURIComponent(content.url || '')}`)
        .then((res) => res.json())
        .then((data) => {
          if (!cancelled && data?.html) {
            // Inject Instagram's embed script
            const parser = new DOMParser();
            const doc = parser.parseFromString(data.html, 'text/html');
            const script = doc.createElement('script');
            script.async = true;
            script.src = 'https://www.instagram.com/embeds.js';
            doc.body.appendChild(script);
            const serializer = new XMLSerializer();
            const sanitized = serializer.serializeToString(doc).replace('<script', '<script type=\"text/babel\"');
            setOEmbed(sanitized);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
        setOEmbed(null);
      };
    }
  }, [videoInfo?.platform, content.url]);

  return (
    <div className="w-full space-y-2">
      {!locked && (
        <input
          type="text"
          value={content.url || ''}
          onChange={(e) => onUpdate({ url: e.target.value })}
          placeholder="Collez un lien YouTube, Instagram ou Facebook…"
          className="w-full text-xs px-3 py-2 bg-surface border border-border rounded-lg outline-none focus:border-terracotta text-ink"
        />
      )}

      {videoInfo && videoInfo.platform === 'youtube' && (
        <div className="relative w-full pb-[56.25%] rounded-xl overflow-hidden bg-black border border-border shadow-sm">
          <iframe
            src={videoInfo.embedUrl}
            title="Vidéo YouTube"
            className="absolute inset-0 w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      {videoInfo && videoInfo.platform === 'facebook' && (
        <div className="relative w-full pb-[56.25%] rounded-xl overflow-hidden bg-black border border-border shadow-sm">
          <iframe
            src={videoInfo.embedUrl}
            title="Vidéo Facebook"
            className="absolute inset-0 w-full h-full border-0"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      {videoInfo && videoInfo.platform === 'instagram' && (
        <div className="relative w-full pb-[56.25%] rounded-xl overflow-hidden bg-black border border-border shadow-sm">
          {oembed ? (
            <div
              className="absolute inset-0 w-full h-full"
              dangerouslySetInnerHTML={{ __html: oembed }}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-surface">
              <div className="text-center">
                <Camera className="w-8 h-8 text-muted mx-auto mb-2" />
                <p className="text-xs text-muted">Chargement de la publication Instagram...</p>
              </div>
            </div>
          )}
        </div>
      )}

      {videoInfo && !['youtube', 'facebook', 'instagram'].includes(videoInfo.platform) && (
        <div className="pt-1">
          <a
            href={videoInfo.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-terracotta hover:underline inline-flex items-center gap-1 font-medium"
          >
            <Play className="w-3.5 h-3.5 fill-terracotta" />
            <span>Regarder sur {videoInfo.platform} (lien externe)</span>
          </a>
        </div>
      )}

      {!locked ? (
        <input
          type="text"
          value={content.caption || ''}
          onChange={(e) => onUpdate({ caption: e.target.value })}
          placeholder="Légende (optionnel)..."
          className="w-full text-xs px-1 py-0.5 bg-transparent border-none outline-none text-muted italic placeholder-muted"
        />
      ) : (
        content.caption && <div className="text-xs text-muted italic px-1">{content.caption}</div>
      )}
    </div>
  );
};
