import json
import secrets
import sys
import requests
from django.conf import settings
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_POST
from django.core.wsgi import get_wsgi_application
from planner import plan

settings.configure(SECRET_KEY=secrets.token_hex(), ROOT_URLCONF=__name__,
                   ALLOWED_HOSTS=['localhost','127.0.0.1','roadcast.internal'],
                   USE_I18N=False, DATA_UPLOAD_MAX_MEMORY_SIZE=4096)


@require_POST
def calculate(request):
    try:
        data = json.loads(request.body)
        if not isinstance(data,dict) or not all(isinstance(data.get(k),str) and
                0 < len(data[k]) <= 120 for k in ('origin','destination','departure')):
            raise ValueError('Enter both locations and departure time.')
        return JsonResponse(plan(data))
    except requests.RequestException as e:
        return JsonResponse({'error':'Routing or forecast service unavailable. Please retry.'},status=502)
    except (KeyError, TypeError, AttributeError, IndexError, OverflowError):
        return JsonResponse({'error':'Invalid trip or incomplete provider response.'},status=400)
    except ValueError as e:
        return JsonResponse({'error':str(e)},status=400)


urlpatterns = [path('api/plan',calculate)]
application = get_wsgi_application()

if __name__ == '__main__':
    if '--function' in sys.argv:
        from wsgiref.util import setup_testing_defaults
        import io
        body = sys.stdin.buffer.read()
        env = {'REQUEST_METHOD':'POST','PATH_INFO':'/api/plan','HTTP_HOST':'roadcast.internal',
               'CONTENT_TYPE':'application/json','CONTENT_LENGTH':str(len(body)),
               'wsgi.input':io.BytesIO(body)}
        setup_testing_defaults(env)
        def respond(status, headers):
            print(status[:3],flush=True)
        from contextlib import closing
        with closing(application(env,respond)) as result:
            sys.stdout.buffer.write(b''.join(result))
    else:
        from django.core.management import execute_from_command_line
        execute_from_command_line(['server.py','runserver','127.0.0.1:8000','--noreload'])
