import React, { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  FileUp,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  X,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useUIStore } from "@/store/ui";
import { parseCASPdf } from "@/services/casParser";
import { db } from "@/services/storage/db";
import { toast } from "sonner";

export function ImportCasModal() {
  const { importCasOpen, closeImportCas } = useUIStore();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [replacePortfolio, setReplacePortfolio] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  type Status = "idle" | "parsing" | "saving" | "success" | "error";
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.type === "application/pdf") {
      setFile(droppedFile);
      setStatus("idle");
    } else {
      toast.error("Please drop a valid PDF file.");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && selectedFile.type === "application/pdf") {
      setFile(selectedFile);
      setStatus("idle");
    }
  };

  const handleRemoveFile = () => {
    setFile(null);
    setPassword("");
    setStatus("idle");
  };

  const resetState = () => {
    setFile(null);
    setPassword("");
    setShowPassword(false);
    setStatus("idle");
    setReplacePortfolio(false);
  };

  const handleImport = async () => {
    if (!file) return;

    setStatus("parsing");
    setErrorMsg("");

    try {
      const result = await parseCASPdf(file, password);

      if (!result.success) {
        setStatus("error");
        setErrorMsg(result.error || "Failed to parse PDF");
        return;
      }

      if (result.holdings.length === 0) {
        setStatus("error");
        setErrorMsg("No mutual fund holdings found in the document.");
        return;
      }

      setStatus("saving");

      if (replacePortfolio) {
        await db.portfolio.clear();
      }

      // Add to DB
      await db.portfolio.bulkAdd(result.holdings as any);

      setStatus("success");
      toast.success(`Successfully imported ${result.holdings.length} funds.`);

      // Close after a short delay
      setTimeout(() => {
        closeImportCas();
        resetState();
      }, 1500);
    } catch (err: any) {
      setStatus("error");
      setErrorMsg(err.message || "An unexpected error occurred.");
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      closeImportCas();
      setTimeout(resetState, 300); // reset after animation
    }
  };

  return (
    <Dialog open={importCasOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md bg-gradient-surface border-border shadow-elegant p-0 overflow-hidden">
        <div className="p-6">
          <DialogHeader className="mb-6">
            <DialogTitle className="text-2xl font-display flex items-center gap-2">
              <FileUp className="h-6 w-6 text-primary" />
              Import CAS Report
            </DialogTitle>
            <DialogDescription>
              Upload your Consolidated Account Statement PDF. Everything is processed locally in
              your browser.
            </DialogDescription>
          </DialogHeader>

          <AnimatePresence mode="wait">
            {!file ? (
              <motion.div
                key="upload-zone"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className={`
                  relative border-2 border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center transition-all cursor-pointer
                  ${isDragging ? "border-primary bg-primary/5" : "border-border/50 hover:border-primary/50 hover:bg-muted/50"}
                `}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept="application/pdf"
                  onChange={handleFileChange}
                />
                <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                  <FileText className="h-7 w-7 text-primary" />
                </div>
                <h3 className="font-medium text-lg mb-1">Drag & drop your PDF</h3>
                <p className="text-sm text-muted-foreground">or click to browse your files</p>
              </motion.div>
            ) : (
              <motion.div
                key="file-details"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-5"
              >
                <div className="flex items-center justify-between p-4 rounded-xl border border-border/50 bg-muted/30 gap-3">
                  <div className="flex items-center gap-3 flex-1 overflow-hidden">
                    <div className="h-10 w-10 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                      <FileText className="h-5 w-5 text-primary" />
                    </div>
                    <div className="flex-1 overflow-hidden">
                      <p className="font-medium text-sm break-all" title={file.name}>
                        {file.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {(file.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    </div>
                  </div>
                  {status === "idle" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={handleRemoveFile}
                      className="shrink-0 h-8 w-8 text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>

                {status === "error" && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg border border-destructive/20"
                  >
                    <AlertCircle className="h-5 w-5 shrink-0" />
                    <p>{errorMsg}</p>
                  </motion.div>
                )}

                {status === "success" && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    className="flex items-start gap-2 text-sm text-success bg-success/10 p-3 rounded-lg border border-success/20"
                  >
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    <p>Portfolio imported successfully!</p>
                  </motion.div>
                )}

                {(status === "idle" || status === "error") && (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium flex items-center gap-2">
                        <Lock className="h-4 w-4 text-muted-foreground" />
                        PDF Password (usually PAN)
                      </label>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="Enter password..."
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && password.trim()) {
                              handleImport();
                            }
                          }}
                          className="bg-background/50 pr-10"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 text-muted-foreground hover:text-foreground"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </div>

                    <label className="flex items-center gap-3 p-3 rounded-lg border border-border/50 hover:bg-muted/20 cursor-pointer transition-colors group">
                      <Checkbox
                        checked={replacePortfolio}
                        onCheckedChange={(c) => setReplacePortfolio(c === true)}
                        className="data-[state=checked]:bg-destructive data-[state=checked]:border-destructive"
                      />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium">Replace current portfolio?</span>
                        <span className="text-xs text-muted-foreground group-hover:text-foreground/80 transition-colors">
                          This will erase existing funds and replace them.
                        </span>
                      </div>
                    </label>

                    <Button className="w-full" onClick={handleImport} disabled={!password.trim()}>
                      Extract & Import
                    </Button>
                  </div>
                )}

                {(status === "parsing" || status === "saving") && (
                  <div className="flex flex-col items-center justify-center py-8 space-y-4">
                    <Loader2 className="h-10 w-10 text-primary animate-spin" />
                    <p className="text-sm font-medium animate-pulse">
                      {status === "parsing"
                        ? "Extracting and analyzing..."
                        : "Saving to portfolio..."}
                    </p>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </DialogContent>
    </Dialog>
  );
}
