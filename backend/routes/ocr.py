from fastapi import APIRouter, HTTPException, Request, Response, status

from backend.models.document import DocumentList

router = APIRouter(prefix="/api", tags=["documents"])


@router.get("/documents", response_model=DocumentList)
def list_documents(request: Request) -> DocumentList:
    documents = request.app.state.store.list()
    return DocumentList(documents=documents, count=len(documents))


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: str, request: Request) -> Response:
    if not request.app.state.store.delete(document_id):
        raise HTTPException(status_code=404, detail="Document not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)

