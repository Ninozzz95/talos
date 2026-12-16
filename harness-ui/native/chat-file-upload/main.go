package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Riga 8 del registro (PC 0.2.7): lo stesso numero di bytePerFile in src/allegati-tetti.mjs; la prova
// tests/allegati-tetti-unici.test.mjs legge questa riga e la confronta.
const maxBytes int64 = 256 * 1024 * 1024
const partialName = "parziale"
const abortFrame uint32 = ^uint32(0)
const tempPrefix = ".talos-chat-upload-"

type uploadError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (e uploadError) Error() string { return e.Message }

func fail(code, message string) error { return uploadError{code, message} }

func reply(value any) {
	_ = json.NewEncoder(os.Stdout).Encode(value)
}

func validName(name string) bool {
	return name != "" && len(name) <= 255 && utf8.ValidString(name) &&
		!strings.ContainsAny(name, "/\\\x00") && filepath.Base(name) == name
}

func validNonce(nonce string) bool {
	if len(nonce) != 36 { return false }
	for _, c := range nonce {
		if c != '-' && (c < '0' || c > '9') && (c < 'a' || c > 'f') { return false }
	}
	return true
}

func numberedName(name string, index int) (string, error) {
	if index == 1 { return name, nil }
	stem, extension := name, ""
	if dot := strings.LastIndexByte(name, '.'); dot > 0 {
		stem, extension = name[:dot], name[dot:]
	}
	suffix := fmt.Sprintf("-%d", index)
	allowed := 255 - len(extension) - len(suffix)
	for len(stem) > allowed {
		_, size := utf8.DecodeLastRuneInString(stem)
		stem = stem[:len(stem)-size]
	}
	if stem == "" { return "", fail("QUERY_INVALID", "Nome del file troppo lungo") }
	return stem + suffix + extension, nil
}

func readFrames(source io.Reader, destination io.Writer) (int64, error) {
	return readFramesUpTo(source, destination, maxBytes, true)
}

// readFramesUpTo reads frames until the empty frame. With strict, a cut stream is an error; without it (accoda)
// the bytes already written stay, so the upload resumes from the real offset.
func readFramesUpTo(source io.Reader, destination io.Writer, limit int64, strict bool) (int64, error) {
	reader := bufio.NewReaderSize(source, 64*1024)
	var total int64
	var header [4]byte
	var buffer [64 * 1024]byte
	overLimit := false
	for {
		if _, err := io.ReadFull(reader, header[:]); err != nil {
			if !strict && !overLimit { return total, nil }
			return 0, fail("UPLOAD_ABORTED", "Caricamento interrotto")
		}
		length := binary.LittleEndian.Uint32(header[:])
		if length == abortFrame { return 0, fail("UPLOAD_ABORTED", "Caricamento interrotto") }
		if length == 0 {
			if overLimit { return 0, fail("PAYLOAD_LIMIT", "File troppo grande: massimo 256 MiB") }
			return total, nil
		}
		remaining := int64(length)
		for remaining > 0 {
			size := int64(len(buffer))
			if remaining < size { size = remaining }
			if _, err := io.ReadFull(reader, buffer[:size]); err != nil {
				if !strict && !overLimit { return total, nil }
				return 0, fail("UPLOAD_ABORTED", "Caricamento interrotto")
			}
			if total+size > limit { overLimit = true }
			if !overLimit { total += size }
			if !overLimit {
				if _, err := destination.Write(buffer[:size]); err != nil {
					return 0, fail("FILE_WRITE_FAILED", "Scrittura del file non riuscita")
				}
			}
			remaining -= size
		}
	}
}

func upload(rootPath, name, nonce string) (map[string]any, error) {
	if !validName(name) || !validNonce(nonce) {
		return nil, fail("QUERY_INVALID", "Nome del file non valido")
	}
	root, err := os.OpenRoot(rootPath)
	if err != nil { return nil, fail("FOLDER_INVALID", "Workspace non disponibile") }
	defer root.Close()
	if err := root.Mkdir("allegati", 0o700); err != nil && !errors.Is(err, os.ErrExist) {
		return nil, fail("FOLDER_INVALID", "Cartella allegati non disponibile")
	}
	attachments, err := root.OpenRoot("allegati")
	if err != nil { return nil, fail("FOLDER_INVALID", "La cartella allegati porta fuori dal workspace") }
	defer attachments.Close()
	temporary := tempPrefix + nonce + ".part"
	file, err := attachments.OpenFile(temporary, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil { return nil, fail("FILE_WRITE_FAILED", "Temporaneo non disponibile") }
	defer attachments.Remove(temporary)
	// The parent starts forwarding bytes only after the directory handle is pinned.
	reply(map[string]any{"ready": true})
	bytes, readErr := readFrames(os.Stdin, file)
	if readErr != nil { _ = file.Close(); return nil, readErr }
	if err := file.Sync(); err != nil { _ = file.Close(); return nil, fail("FILE_WRITE_FAILED", "Sincronizzazione non riuscita") }
	if err := file.Close(); err != nil { return nil, fail("FILE_WRITE_FAILED", "Chiusura del file non riuscita") }
	for index := 1; index <= 10000; index++ {
		finalName, err := numberedName(name, index)
		if err != nil { return nil, err }
		err = attachments.Link(temporary, finalName)
		if errors.Is(err, os.ErrExist) { continue }
		if err != nil { return nil, fail("FILE_WRITE_FAILED", "Pubblicazione del file non riuscita") }
		return map[string]any{"tipo": "file", "nome": finalName,
			"percorso": "allegati/" + finalName, "bytes": bytes}, nil
	}
	return nil, fail("FILE_EXISTS", "Troppi file con lo stesso nome")
}

// appendPiece is the "accoda" mode (riga 8, scelta A: pezzi da 8 MiB con ripresa). Same pinned-directory gate as
// upload (BUG-20): the attachment folder is opened with os.OpenRoot, the partial file is opened inside it, never
// through a link, and its length must equal the offset the server expects. Over the limit the file goes back to
// offset and the piece is refused.
func appendPiece(rootPath, offsetText, limitText string) (map[string]any, error) {
	offset, err := strconv.ParseInt(offsetText, 10, 64)
	if err != nil || offset < 0 || offset > maxBytes { return nil, fail("QUERY_INVALID", "Offset non valido") }
	limit, err := strconv.ParseInt(limitText, 10, 64)
	if err != nil || limit <= 0 || offset+limit > maxBytes { return nil, fail("QUERY_INVALID", "Lunghezza del pezzo non valida") }
	root, err := os.OpenRoot(rootPath)
	if err != nil { return nil, fail("FOLDER_INVALID", "Cartella dell allegato non disponibile") }
	defer root.Close()
	flags := os.O_WRONLY
	if offset == 0 { flags |= os.O_CREATE | os.O_EXCL }
	if info, err := root.Lstat(partialName); offset > 0 && (err != nil || !info.Mode().IsRegular()) {
		return nil, fail("FILE_WRITE_FAILED", "Il parziale non e un file")
	}
	file, err := root.OpenFile(partialName, flags, 0o600)
	if err != nil { return nil, fail("FILE_WRITE_FAILED", "Parziale non disponibile") }
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() != offset {
		return nil, fail("FILE_WRITE_FAILED", "Il parziale non ha la lunghezza attesa")
	}
	if _, err := file.Seek(offset, io.SeekStart); err != nil { return nil, fail("FILE_WRITE_FAILED", "Posizione non raggiungibile") }
	reply(map[string]any{"ready": true})
	written, readErr := readFramesUpTo(os.Stdin, file, limit, false)
	if readErr != nil {
		_ = file.Truncate(offset)
		return nil, readErr
	}
	if err := file.Sync(); err != nil { return nil, fail("FILE_WRITE_FAILED", "Sincronizzazione non riuscita") }
	return map[string]any{"bytes": offset + written}, nil
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--version" {
		fmt.Printf("talos-chat-upload 0.2.0 %s\n", runtime.Version())
		return
	}
	if len(os.Args) == 2 && os.Args[1] == "--modi" {
		reply(map[string]any{"ok": true, "modi": []string{"accoda"}})
		return
	}
	if len(os.Args) == 5 && os.Args[1] == "accoda" {
		result, err := appendPiece(os.Args[2], os.Args[3], os.Args[4])
		if err != nil {
			var coded uploadError
			if !errors.As(err, &coded) { coded = uploadError{"FILE_WRITE_FAILED", "Caricamento del pezzo non riuscito"} }
			reply(map[string]any{"ok": false, "code": coded.Code, "message": coded.Message})
			return
		}
		reply(map[string]any{"ok": true, "data": result})
		return
	}
	if len(os.Args) != 4 {
		reply(map[string]any{"ok": false, "code": "QUERY_INVALID", "message": "Argomenti del caricamento non validi"})
		return
	}
	result, err := upload(os.Args[1], os.Args[2], os.Args[3])
	if err != nil {
		var coded uploadError
		if !errors.As(err, &coded) { coded = uploadError{"FILE_WRITE_FAILED", "Caricamento del file non riuscito"} }
		reply(map[string]any{"ok": false, "code": coded.Code, "message": coded.Message})
		return
	}
	reply(map[string]any{"ok": true, "data": result})
}
