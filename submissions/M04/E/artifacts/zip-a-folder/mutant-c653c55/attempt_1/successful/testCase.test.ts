import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ZipAFolder, COMPRESSION_LEVEL } from '../../../../../../../../../../../../subject_repositories/zip-a-folder/lib/ZipAFolder';

describe('ZipAFolder.zip with uncompressed compression', () => {
    it('should produce a zip archive whose entries are stored (not deflated)', async () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zipafolder-test-'));
        const srcDir = path.join(tmpDir, 'src');
        const zipPath = path.join(tmpDir, 'out.zip');

        try {
            fs.mkdirSync(srcDir);
            // Highly compressible content: a long run of the same character.
            const content = 'a'.repeat(10000);
            fs.writeFileSync(path.join(srcDir, 'file.txt'), content);

            await ZipAFolder.zip(srcDir, zipPath, {
                compression: COMPRESSION_LEVEL.uncompressed,
            });

            const buf = fs.readFileSync(zipPath);

            // Locate the local file header signature for the entry.
            const sig = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
            const headerOffset = buf.indexOf(sig);
            expect(headerOffset).toBeGreaterThanOrEqual(0);

            // Compression method is at offset 8 within the local file header.
            const compressionMethod = buf.readUInt16LE(headerOffset + 8);
            // 0 = stored, 8 = deflate
            expect(compressionMethod).toBe(0);

            // The stored content should appear verbatim in the archive.
            expect(buf.includes(Buffer.from(content))).toBe(true);
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });
});