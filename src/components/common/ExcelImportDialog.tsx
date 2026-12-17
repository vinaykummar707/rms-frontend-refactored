import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import {
  downloadExcelTemplate,
  EXCEL_HEADER_SPECS,
  readExcelFile,
  type ExcelValidationResult,
  type ImportEntityType,
} from "@/shared/utils/excelImport";

interface ExcelImportDialogProps<TPayload> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entity: ImportEntityType;
  title: string;
  description: string;
  sampleRows: Record<string, unknown>[];
  validateRows: (
    headers: string[],
    rawRows: Record<string, unknown>[]
  ) => ExcelValidationResult<TPayload>;
  onImportBatch: (payloads: TPayload[]) => Promise<void>;
}

export function ExcelImportDialog<TPayload>({
  open,
  onOpenChange,
  entity,
  title,
  description,
  sampleRows,
  validateRows,
  onImportBatch,
}: ExcelImportDialogProps<TPayload>) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState("");
  const [parseError, setParseError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [validation, setValidation] =
    useState<ExcelValidationResult<TPayload> | null>(null);

  const spec = EXCEL_HEADER_SPECS[entity];

  const resetState = () => {
    setFileName("");
    setParseError("");
    setSubmitError("");
    setValidation(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !isImporting) {
      resetState();
    }
    if (!isImporting) {
      onOpenChange(nextOpen);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setParseError("");
    setSubmitError("");
    setIsParsing(true);

    try {
      const { headers, rows } = await readExcelFile(file);
      const result = validateRows(headers, rows);
      setValidation(result);
    } catch (err) {
      setValidation(null);
      setParseError(
        err instanceof Error ? err.message : "Failed to parse Excel file."
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!validation || validation.hasErrors || validation.validPayloads.length === 0) {
      return;
    }

    setSubmitError("");
    setIsImporting(true);
    try {
      await onImportBatch(validation.validPayloads);
      resetState();
      onOpenChange(false);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Batch import failed. No records were saved."
      );
    } finally {
      setIsImporting(false);
    }
  };

  const previewKeys =
    validation && validation.rows.length > 0
      ? Object.keys(validation.rows[0].raw)
      : [...spec.required, ...spec.optional];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-2rem)] flex-col overflow-hidden sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 text-brand-text" />
            <span>{title}</span>
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {/* Column Spec & Template Download */}
          <div className="min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-surface-tinted/50 p-3">
            <div className="min-w-0 space-y-1 text-xs">
              <div className="font-semibold text-foreground">
                Exact Case-Sensitive Columns
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {spec.required.map((col) => (
                  <Badge key={col} variant="brand" className="font-mono">
                    {col} *
                  </Badge>
                ))}
                {spec.optional.map((col) => (
                  <Badge key={col} variant="secondary" className="font-mono">
                    {col}
                  </Badge>
                ))}
              </div>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => downloadExcelTemplate(entity, sampleRows)}
              className="shrink-0"
            >
              <Download data-icon="inline-start" />
              <span>Template (.xlsx)</span>
            </Button>
          </div>

          {/* File Picker */}
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <Button
              type="button"
              variant="neutral"
              onClick={() => fileInputRef.current?.click()}
              disabled={isParsing || isImporting}
            >
              {isParsing ? (
                <>
                  <Spinner data-icon="inline-start" />
                  <span>Validating...</span>
                </>
              ) : (
                <>
                  <Upload data-icon="inline-start" />
                  <span>{fileName ? "Choose Another File" : "Select Excel File"}</span>
                </>
              )}
            </Button>
            {fileName && (
              <span className="text-xs font-medium text-foreground truncate max-w-xs">
                {fileName}
              </span>
            )}
          </div>

          {parseError && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>File Error</AlertTitle>
              <AlertDescription>{parseError}</AlertDescription>
            </Alert>
          )}

          {submitError && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>Batch Transaction Rolled Back</AlertTitle>
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}

          {validation && validation.headerErrors.length > 0 && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>Column Validation Failed</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4 space-y-0.5 text-xs">
                  {validation.headerErrors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          {validation && validation.rows.length > 0 && (
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  Validation Preview ({validation.rows.length} rows)
                </span>
                {validation.hasErrors ? (
                  <Badge variant="destructive">
                    {validation.rows.filter((r) => r.errors.length > 0).length} row(s) with errors
                  </Badge>
                ) : (
                  <Badge variant="success">
                    <CheckCircle2 data-icon="inline-start" />
                    All {validation.validPayloads.length} rows valid
                  </Badge>
                )}
              </div>

              <div className="w-full max-w-full max-h-64 overflow-auto rounded-lg border border-border">
                <Table className="min-w-max">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12 whitespace-nowrap">Row</TableHead>
                      {previewKeys.map((key) => (
                        <TableHead key={key} className="font-mono text-xs whitespace-nowrap">
                          {key}
                        </TableHead>
                      ))}
                      <TableHead className="whitespace-nowrap">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {validation.rows.map((row) => (
                      <TableRow key={row.rowNumber}>
                        <TableCell className="tabular-nums text-xs text-muted-foreground whitespace-nowrap">
                          {row.rowNumber}
                        </TableCell>
                        {previewKeys.map((key) => (
                          <TableCell key={key} className="text-xs max-w-[160px] truncate">
                            {row.raw[key] || "—"}
                          </TableCell>
                        ))}
                        <TableCell className="text-xs min-w-[180px] whitespace-normal">
                          {row.errors.length === 0 ? (
                            <Badge variant="success">Valid</Badge>
                          ) : (
                            <span className="text-destructive font-medium">
                              {row.errors.join(" ")}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="neutral"
            onClick={() => handleOpenChange(false)}
            disabled={isImporting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={
              !validation ||
              validation.hasErrors ||
              validation.validPayloads.length === 0 ||
              isImporting
            }
            onClick={handleConfirmImport}
          >
            {isImporting ? (
              <>
                <Spinner data-icon="inline-start" />
                <span>Importing Batch...</span>
              </>
            ) : (
              <span>
                Import {validation && !validation.hasErrors ? validation.validPayloads.length : 0} Record(s)
              </span>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
