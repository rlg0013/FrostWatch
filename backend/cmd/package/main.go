package main

import (
	"archive/zip"
	"io"
	"log"
	"os"
)

func check(err error) {
	if err != nil {
		log.Fatal(err)
	}
}
func main() {
	src, err := os.Open("dist/bootstrap")
	check(err)
	defer src.Close()
	dst, err := os.Create("dist/" + os.Args[1] + ".zip")
	check(err)
	z := zip.NewWriter(dst)
	h := zip.FileHeader{Name: "bootstrap", Method: zip.Deflate}
	h.SetMode(0755)
	w, err := z.CreateHeader(&h)
	check(err)
	_, err = io.Copy(w, src)
	check(err)
	check(z.Close())
	check(dst.Close())
}
