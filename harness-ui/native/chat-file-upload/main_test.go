package main

// Riga 8 del registro (PC 0.2.7): le prove del modo "accoda" e del tetto da 256 MiB. Go non c e sul PC di chi scrive;
// le esegue tests/aiutante-allegati-go.test.mjs con TALOS_GO_BINARY, cioe la CI (ci.yml, go 1.27.1).

import (
	"bytes"
	"encoding/binary"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func frames(parts ...[]byte) []byte {
	var out bytes.Buffer
	for _, p := range parts {
		var h [4]byte
		binary.LittleEndian.PutUint32(h[:], uint32(len(p)))
		out.Write(h[:])
		out.Write(p)
	}
	return out.Bytes()
}

func withStdin(t *testing.T, data []byte, run func()) {
	t.Helper()
	r, w, err := os.Pipe()
	if err != nil { t.Fatal(err) }
	old := os.Stdin
	os.Stdin = r
	defer func() { os.Stdin = old; _ = r.Close() }()
	go func() { _, _ = w.Write(data); _ = w.Close() }()
	run()
}

func codeOf(err error) string {
	var coded uploadError
	if errors.As(err, &coded) { return coded.Code }
	return ""
}

func TestMaxBytesIs256MiB(t *testing.T) {
	if maxBytes != 256*1024*1024 { t.Fatalf("maxBytes = %d", maxBytes) }
}

func TestStrictUploadRefusesCutStream(t *testing.T) {
	var out bytes.Buffer
	data := frames([]byte("abc"))
	if _, err := readFrames(bytes.NewReader(data), &out); codeOf(err) != "UPLOAD_ABORTED" {
		t.Fatalf("a cut stream must be UPLOAD_ABORTED, got %v", err)
	}
}

func TestAccodaKeepsBytesOfACutStream(t *testing.T) {
	var out bytes.Buffer
	data := frames([]byte("abc"), []byte("de"))
	n, err := readFramesUpTo(bytes.NewReader(data), &out, 10, false)
	if err != nil || n != 5 || out.String() != "abcde" { t.Fatalf("n=%d err=%v out=%q", n, err, out.String()) }
}

func TestAccodaRefusesMoreThanThePiece(t *testing.T) {
	var out bytes.Buffer
	data := frames([]byte("abcdef"), nil)
	if _, err := readFramesUpTo(bytes.NewReader(data), &out, 4, false); codeOf(err) != "PAYLOAD_LIMIT" {
		t.Fatalf("over the piece must be PAYLOAD_LIMIT, got %v", err)
	}
}

func TestAppendPieceInOrder(t *testing.T) {
	dir := t.TempDir()
	withStdin(t, frames([]byte("hello "), nil), func() {
		res, err := appendPiece(dir, "0", "8")
		if err != nil || res["bytes"].(int64) != 6 { t.Fatalf("first piece: %v %v", res, err) }
	})
	withStdin(t, frames([]byte("world"), nil), func() {
		res, err := appendPiece(dir, "6", "8")
		if err != nil || res["bytes"].(int64) != 11 { t.Fatalf("second piece: %v %v", res, err) }
	})
	got, _ := os.ReadFile(filepath.Join(dir, partialName))
	if string(got) != "hello world" { t.Fatalf("partial = %q", got) }
}

func TestAppendPieceWrongOffsetRefused(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, partialName), []byte("abc"), 0o600); err != nil { t.Fatal(err) }
	withStdin(t, frames([]byte("x"), nil), func() {
		if _, err := appendPiece(dir, "1", "8"); codeOf(err) != "FILE_WRITE_FAILED" { t.Fatalf("wrong offset must be refused, got %v", err) }
	})
	withStdin(t, frames([]byte("x"), nil), func() {
		if _, err := appendPiece(dir, "0", "8"); codeOf(err) != "FILE_WRITE_FAILED" { t.Fatalf("offset 0 over an existing partial must be refused, got %v", err) }
	})
}

func TestAppendPieceOverLimitRollsBack(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, partialName), []byte("abc"), 0o600); err != nil { t.Fatal(err) }
	withStdin(t, frames([]byte("defghij"), nil), func() {
		if _, err := appendPiece(dir, "3", "4"); codeOf(err) != "PAYLOAD_LIMIT" { t.Fatalf("over the piece: %v", err) }
	})
	got, _ := os.ReadFile(filepath.Join(dir, partialName))
	if string(got) != "abc" { t.Fatalf("the partial must go back to the offset, got %q", got) }
}

func TestAppendPieceRefusesALink(t *testing.T) {
	dir := t.TempDir()
	outside := filepath.Join(t.TempDir(), "outside")
	if err := os.WriteFile(outside, []byte("abc"), 0o600); err != nil { t.Fatal(err) }
	if err := os.Symlink(outside, filepath.Join(dir, partialName)); err != nil { t.Skip("symlinks not available: ", err) }
	withStdin(t, frames([]byte("x"), nil), func() {
		if _, err := appendPiece(dir, "3", "8"); err == nil { t.Fatal("a link as partial must be refused") }
	})
	got, _ := os.ReadFile(outside)
	if string(got) != "abc" { t.Fatalf("the file outside changed: %q", got) }
}

func TestAppendPieceBadArguments(t *testing.T) {
	dir := t.TempDir()
	for _, args := range [][2]string{{"-1", "8"}, {"x", "8"}, {"0", "0"}, {"0", "268435457"}} {
		if _, err := appendPiece(dir, args[0], args[1]); codeOf(err) != "QUERY_INVALID" { t.Fatalf("%v: %v", args, err) }
	}
}
