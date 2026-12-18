import { ImagePlus } from 'lucide-react';
import { useRef } from 'react';
import { IconButton } from '../../plugin-api/IconButton';
import type { PluginViewProps } from '../../plugin-api/react';
import { insertImageFiles } from './prepare';
import './style.css';

const TITLE = '画像を挿入（貼り付け・ドラッグ&ドロップでも入れられます）';

function resetSoChoosingTheSameFileAgainFiresChange(input: HTMLInputElement) {
  input.value = '';
}

export function ImagesToolbar({ model, dispatch }: PluginViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasSlide = model.deck.slides.length > 0;
  return (
    <>
      <IconButton label="画像" title={TITLE} disabled={!hasSlide} onClick={() => inputRef.current?.click()}>
        <ImagePlus />
      </IconButton>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-images-input
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          resetSoChoosingTheSameFileAgainFiresChange(e.target);
          if (files.length > 0) void insertImageFiles(files, dispatch);
        }}
      />
    </>
  );
}
